'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type {
  HandLandmarker,
  HandLandmarkerResult,
} from '@mediapipe/tasks-vision'
import * as THREE from 'three'

type GestureParticleSceneProps = {
  onChargeComplete?: () => void
}

type CameraStatus =
  | 'initializing'
  | 'ready'
  | 'no-hand'
  | 'permission-denied'
  | 'in-use'
  | 'insecure-context'
  | 'unavailable'
  | 'error'

type ShapeKey = 'galaxy' | 'heart' | 'saturn' | 'flower'

const PARTICLE_COUNT = 5200
const ENTRY_THRESHOLD = 0.985
const ENTRY_HOLD_MS = 650
const SHAPES: Array<{ key: ShapeKey; label: string }> = [
  { key: 'galaxy', label: 'Galaxy' },
  { key: 'heart', label: 'Heart' },
  { key: 'saturn', label: 'Saturn' },
  { key: 'flower', label: 'Flower' },
]

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function lerp(from: number, to: number, alpha: number) {
  return from + (to - from) * alpha
}

function dist(a: { x: number; y: number }, b: { x: number; y: number }) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function normalizePositions(positions: Float32Array) {
  let maxLength = 0
  for (let i = 0; i < positions.length; i += 3) {
    const length = Math.hypot(positions[i], positions[i + 1], positions[i + 2])
    if (length > maxLength) {
      maxLength = length
    }
  }

  if (maxLength <= 0.0001) return positions

  const scale = 1 / maxLength
  for (let i = 0; i < positions.length; i += 1) {
    positions[i] *= scale
  }

  return positions
}

function createGalaxy(count: number) {
  const positions = new Float32Array(count * 3)
  const arms = 5

  for (let i = 0; i < count; i += 1) {
    const ratio = i / count
    const arm = i % arms
    const radius = Math.pow(Math.random(), 0.62)
    const angle = radius * 9.5 + (arm / arms) * Math.PI * 2
    const swirl = (Math.random() - 0.5) * 0.85

    const x = Math.cos(angle + swirl) * radius
    const y = (Math.random() - 0.5) * 0.34 * (1 - radius)
    const z = Math.sin(angle + swirl) * radius

    const i3 = i * 3
    positions[i3] = x + (Math.random() - 0.5) * 0.08
    positions[i3 + 1] = y + (Math.random() - 0.5) * 0.04
    positions[i3 + 2] = z + (Math.random() - 0.5) * 0.08 + ratio * 0.02
  }

  return normalizePositions(positions)
}

function createHeart(count: number) {
  const positions = new Float32Array(count * 3)

  for (let i = 0; i < count; i += 1) {
    const t = Math.random() * Math.PI * 2
    const shrink = Math.pow(Math.random(), 0.72)

    const x2d =
      16 * Math.pow(Math.sin(t), 3) * 0.055 * shrink + (Math.random() - 0.5) * 0.06
    const y2d =
      (13 * Math.cos(t) -
        5 * Math.cos(2 * t) -
        2 * Math.cos(3 * t) -
        Math.cos(4 * t)) *
      0.055 *
      shrink

    const i3 = i * 3
    positions[i3] = x2d
    positions[i3 + 1] = y2d * 0.82 + 0.05
    positions[i3 + 2] = (Math.random() - 0.5) * 0.34 * (1 - shrink + 0.08)
  }

  return normalizePositions(positions)
}

function createSaturn(count: number) {
  const positions = new Float32Array(count * 3)

  for (let i = 0; i < count; i += 1) {
    const i3 = i * 3
    const ringChance = Math.random()

    if (ringChance > 0.22) {
      const theta = Math.random() * Math.PI * 2
      const ringRadius = 0.66 + Math.random() * 0.5
      const thickness = (Math.random() - 0.5) * 0.095

      positions[i3] = Math.cos(theta) * ringRadius
      positions[i3 + 1] = thickness
      positions[i3 + 2] = Math.sin(theta) * ringRadius
    } else {
      const phi = Math.acos(1 - 2 * Math.random())
      const theta = Math.random() * Math.PI * 2
      const radius = Math.cbrt(Math.random()) * 0.45

      positions[i3] = radius * Math.sin(phi) * Math.cos(theta)
      positions[i3 + 1] = radius * Math.cos(phi)
      positions[i3 + 2] = radius * Math.sin(phi) * Math.sin(theta)
    }
  }

  return normalizePositions(positions)
}

function createFlower(count: number) {
  const positions = new Float32Array(count * 3)
  const petals = 7

  for (let i = 0; i < count; i += 1) {
    const t = Math.random() * Math.PI * 2
    const bloom = Math.abs(Math.sin(petals * t))
    const radius = (0.22 + 0.95 * bloom) * Math.pow(Math.random(), 0.68)

    const i3 = i * 3
    positions[i3] = Math.cos(t) * radius + (Math.random() - 0.5) * 0.05
    positions[i3 + 1] = (Math.random() - 0.5) * 0.22 + bloom * 0.05
    positions[i3 + 2] = Math.sin(t) * radius + (Math.random() - 0.5) * 0.05
  }

  return normalizePositions(positions)
}

function createShapePositions(shape: ShapeKey, count: number) {
  if (shape === 'heart') return createHeart(count)
  if (shape === 'saturn') return createSaturn(count)
  if (shape === 'flower') return createFlower(count)
  return createGalaxy(count)
}

function opennessFromLandmarks(landmarks: Array<{ x: number; y: number }>) {
  const wrist = landmarks[0]
  const indexBase = landmarks[5]
  const pinkyBase = landmarks[17]
  const thumbTip = landmarks[4]
  const thumbJoint = landmarks[2]
  const tips = [landmarks[8], landmarks[12], landmarks[16], landmarks[20]]

  const handScale = Math.max(dist(indexBase, pinkyBase), 0.05)
  const tipSpread =
    tips.reduce((sum, tip) => sum + dist(tip, wrist) / handScale, 0) / tips.length
  const thumbSpread = dist(thumbTip, thumbJoint) / handScale

  return clamp((tipSpread - 1.2) / 0.9 + (thumbSpread - 0.22) * 0.24, 0, 1)
}

export function GestureParticleScene({ onChargeComplete }: GestureParticleSceneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const [shape, setShape] = useState<ShapeKey>('galaxy')
  const [particleColor, setParticleColor] = useState('#7ef6ff')
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('initializing')
  const [gestureOpen, setGestureOpen] = useState(0)
  const [isFullscreen, setIsFullscreen] = useState(false)

  const opennessTargetRef = useRef(0)
  const shapeRef = useRef<ShapeKey>('galaxy')
  const colorRef = useRef('#7ef6ff')
  const entryStartAtRef = useRef(0)
  const hasEnteredRef = useRef(false)

  useEffect(() => {
    shapeRef.current = shape
  }, [shape])

  useEffect(() => {
    colorRef.current = particleColor
  }, [particleColor])

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === containerRef.current)
    }

    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    let animationId: number | null = null
    let stream: MediaStream | null = null
    let video: HTMLVideoElement | null = null
    let handLandmarker: HandLandmarker | null = null
    let lastUiUpdate = 0

    const setup = async () => {
      const isLocalhost =
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1'

      if (!window.isSecureContext && !isLocalhost) {
        setCameraStatus('insecure-context')
        return
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraStatus('unavailable')
        return
      }

      try {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
              facingMode: 'user',
              width: { ideal: 960 },
              height: { ideal: 540 },
            },
          })
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: true,
          })
        }

        if (cancelled || !stream) return

        video = document.createElement('video')
        video.autoplay = true
        video.muted = true
        video.playsInline = true
        video.srcObject = stream
        await video.play()

        const vision = await import('@mediapipe/tasks-vision')
        const resolver = await vision.FilesetResolver.forVisionTasks('/mediapipe/wasm')

        handLandmarker = await vision.HandLandmarker.createFromOptions(resolver, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
          },
          numHands: 1,
          runningMode: 'VIDEO',
          minHandDetectionConfidence: 0.52,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.45,
        })

        if (cancelled || !video || !handLandmarker) return

        setCameraStatus('ready')

        const detectLoop = () => {
          if (cancelled || !video || !handLandmarker) return

          const result = handLandmarker.detectForVideo(
            video,
            performance.now(),
          ) as HandLandmarkerResult

          const primaryHand = result.landmarks?.[0]
          if (primaryHand && primaryHand.length >= 21) {
            const open = opennessFromLandmarks(primaryHand)
            opennessTargetRef.current = open

            if (open >= ENTRY_THRESHOLD) {
              if (!entryStartAtRef.current) {
                entryStartAtRef.current = performance.now()
              }

              const heldMs = performance.now() - entryStartAtRef.current
              if (heldMs >= ENTRY_HOLD_MS && !hasEnteredRef.current) {
                hasEnteredRef.current = true
                onChargeComplete?.()
              }
            } else {
              entryStartAtRef.current = 0
            }

            if (performance.now() - lastUiUpdate > 60) {
              setGestureOpen((prev) => lerp(prev, open, 0.22))
              setCameraStatus('ready')
              lastUiUpdate = performance.now()
            }
          } else {
            opennessTargetRef.current = 0
            entryStartAtRef.current = 0
            if (performance.now() - lastUiUpdate > 120) {
              setGestureOpen((prev) => lerp(prev, 0, 0.2))
              setCameraStatus('no-hand')
              lastUiUpdate = performance.now()
            }
          }

          animationId = requestAnimationFrame(detectLoop)
        }

        animationId = requestAnimationFrame(detectLoop)
      } catch (error) {
        const isDomError = error instanceof DOMException

        if (isDomError && (error.name === 'NotAllowedError' || error.name === 'SecurityError')) {
          setCameraStatus('permission-denied')
          return
        }

        if (isDomError && (error.name === 'NotReadableError' || error.name === 'AbortError')) {
          setCameraStatus('in-use')
          return
        }

        setCameraStatus('error')
      }
    }

    void setup()

    return () => {
      cancelled = true
      if (animationId) cancelAnimationFrame(animationId)
      handLandmarker?.close?.()
      if (video) {
        video.pause()
        video.srcObject = null
      }
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [onChargeComplete])

  useEffect(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return

    let renderAnimationId: number | null = null

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))

    const scene = new THREE.Scene()
    scene.fog = new THREE.FogExp2('#070611', 0.18)

    const camera = new THREE.PerspectiveCamera(54, 1, 0.1, 100)
    camera.position.set(0, 0, 4.7)

    const geometry = new THREE.BufferGeometry()
    const drawPositions = new Float32Array(PARTICLE_COUNT * 3)
    geometry.setAttribute('position', new THREE.BufferAttribute(drawPositions, 3))

    const material = new THREE.PointsMaterial({
      color: new THREE.Color(colorRef.current),
      size: 0.044,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    })

    const points = new THREE.Points(geometry, material)
    scene.add(points)

    let currentShape = shapeRef.current
    let currentColor = colorRef.current
    let basePositions = createShapePositions(currentShape, PARTICLE_COUNT)
    let smoothOpen = 0
    let expansion = 1
    let particleScale = 1

    const resize = () => {
      const width = container.clientWidth
      const height = container.clientHeight
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setSize(width, height, false)
    }

    resize()
    const startedAt = performance.now()

    const animate = () => {
      const nowShape = shapeRef.current
      if (nowShape !== currentShape) {
        currentShape = nowShape
        basePositions = createShapePositions(currentShape, PARTICLE_COUNT)
      }

      const nowColor = colorRef.current
      if (nowColor !== currentColor) {
        currentColor = nowColor
        material.color.set(currentColor)
      }

      smoothOpen = lerp(smoothOpen, opennessTargetRef.current, 0.1)
      expansion = lerp(expansion, 0.86 + smoothOpen * 2.15, 0.08)
      particleScale = lerp(particleScale, 0.86 + smoothOpen * 1.28, 0.08)

      const elapsed = (performance.now() - startedAt) / 1000
      const positionAttribute = geometry.getAttribute('position') as THREE.BufferAttribute

      for (let i = 0; i < PARTICLE_COUNT; i += 1) {
        const i3 = i * 3
        const bx = basePositions[i3]
        const by = basePositions[i3 + 1]
        const bz = basePositions[i3 + 2]

        const drift = 0.02 * Math.sin(elapsed * 1.8 + i * 0.013)
        const wobble = 0.016 * Math.cos(elapsed * 1.35 + i * 0.017)

        drawPositions[i3] = bx * expansion + drift
        drawPositions[i3 + 1] = by * expansion * 0.95 + wobble
        drawPositions[i3 + 2] = bz * expansion + drift * 0.6
      }

      positionAttribute.needsUpdate = true
      points.rotation.y += 0.0016 + smoothOpen * 0.0016
      points.rotation.x = Math.sin(elapsed * 0.22) * 0.17

      material.size = 0.034 + smoothOpen * 0.028
      points.scale.setScalar(particleScale)
      camera.position.z = lerp(camera.position.z, 4.9 - smoothOpen * 1.05, 0.05)

      renderer.render(scene, camera)
      renderAnimationId = requestAnimationFrame(animate)
    }

    const onResize = () => resize()
    window.addEventListener('resize', onResize)

    animate()

    return () => {
      window.removeEventListener('resize', onResize)
      if (renderAnimationId) cancelAnimationFrame(renderAnimationId)
      geometry.dispose()
      material.dispose()
      renderer.dispose()
    }
  }, [])

  const statusText = useMemo(() => {
    if (cameraStatus === 'ready') return 'Camera online'
    if (cameraStatus === 'no-hand') return 'Show your hand to control particles'
    if (cameraStatus === 'permission-denied') return 'Camera permission denied'
    if (cameraStatus === 'in-use') return 'Camera is in use by another app'
    if (cameraStatus === 'insecure-context') return 'Use localhost or HTTPS for camera access'
    if (cameraStatus === 'unavailable') return 'Camera unavailable in this browser'
    if (cameraStatus === 'error') return 'Camera initialization failed'
    return 'Initializing camera...'
  }, [cameraStatus])

  const toggleFullscreen = async () => {
    const root = containerRef.current
    if (!root) return

    if (document.fullscreenElement === root) {
      await document.exitFullscreen()
      return
    }

    await root.requestFullscreen()
  }

  return (
    <section
      ref={containerRef}
      className="relative h-screen w-full overflow-hidden bg-[radial-gradient(circle_at_20%_20%,#12303f_0%,transparent_36%),radial-gradient(circle_at_82%_80%,#3e174f_0%,transparent_38%),linear-gradient(145deg,#02060d_0%,#040a16_48%,#050611_100%)]"
    >
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_0%,rgba(3,5,12,0.45)_62%,rgba(2,3,10,0.82)_100%)]" />

      <header className="absolute top-4 left-4 right-4 z-20 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="max-w-md rounded-2xl border border-cyan-200/20 bg-[#04101f]/65 px-4 py-3 backdrop-blur-md">
          <p className="text-[11px] uppercase tracking-[0.24em] text-cyan-100/75">
            Cecil Brain Entry
          </p>
          <h1 className="mt-1 text-xl font-semibold text-cyan-50 sm:text-2xl">
            Real-Time Gesture Particle Core
          </h1>
          <p className="mt-1 text-sm text-cyan-100/70">
            Open your hand to expand. Hold at 100% to enter the star field.
          </p>
        </div>

        <div className="rounded-2xl border border-cyan-200/20 bg-[#04101f]/72 p-3 backdrop-blur-md">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <label className="flex flex-col gap-1 text-xs uppercase tracking-[0.18em] text-cyan-100/75">
              Shape
              <select
                value={shape}
                onChange={(event) => setShape(event.target.value as ShapeKey)}
                className="pointer-events-auto rounded-lg border border-cyan-100/25 bg-[#0a1b2d] px-3 py-2 text-sm normal-case tracking-normal text-cyan-50 outline-none transition hover:border-cyan-100/45"
              >
                {SHAPES.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs uppercase tracking-[0.18em] text-cyan-100/75">
              Color
              <input
                value={particleColor}
                onChange={(event) => setParticleColor(event.target.value)}
                type="color"
                className="pointer-events-auto h-10 w-14 cursor-pointer rounded-lg border border-cyan-100/25 bg-[#0a1b2d] p-1"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="pointer-events-auto mt-3 w-full rounded-lg border border-cyan-100/30 bg-cyan-300/12 px-3 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-cyan-50 transition hover:bg-cyan-300/22"
          >
            {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          </button>
        </div>
      </header>

      <div className="absolute right-4 bottom-4 z-20 rounded-2xl border border-cyan-200/20 bg-[#04101f]/70 px-4 py-3 backdrop-blur-md sm:min-w-[320px]">
        <p className="text-[11px] uppercase tracking-[0.2em] text-cyan-100/75">Gesture Status</p>
        <p className="mt-1 text-sm text-cyan-50">{statusText}</p>

        <div className="mt-3">
          <div className="mb-1 flex items-center justify-between text-[11px] uppercase tracking-[0.18em] text-cyan-100/75">
            <span>Hand Open</span>
            <span>{Math.round(gestureOpen * 100)}%</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-cyan-900/45">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-300 via-sky-300 to-teal-200 transition-all duration-75"
              style={{ width: `${Math.round(gestureOpen * 100)}%` }}
            />
          </div>
        </div>
      </div>
    </section>
  )
}
