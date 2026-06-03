'use client'

import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type {
  HandLandmarker,
  HandLandmarkerResult,
} from '@mediapipe/tasks-vision'
import { HandController } from '@/lib/hand/hand-controller'
import type { InteractionState } from '@/lib/hand/types'

type HandStatus =
  | 'initializing'
  | 'active'
  | 'permission-denied'
  | 'in-use'
  | 'insecure-context'
  | 'unavailable'
  | 'error'

type GestureMode = InteractionState

type HandTrackingProps = {
  targetRef: RefObject<HTMLDivElement | null>
  onStatusChange?: (status: HandStatus) => void
  selectedNodeId?: string | null
  hoveredNodeId?: string | null
  onSelectNode?: (nodeId: string) => void
  onMoveSelectedNode?: (screenX: number, screenY: number) => void
  onThrowSelectedNode?: (velocityX: number, velocityY: number) => void
}

type Landmark = {
  x: number
  y: number
  z: number
}

type OverlayPoint = {
  x: number
  y: number
  z: number
}

type TrailPoint = {
  id: number
  x: number
  y: number
  life: number
  handIndex: number
}

type CalibrationConfig = {
  pinchSensitivity: number
  zoomSensitivity: number
  cursorSmoothing: number
  landmarkSmoothing: number
  trailDecay: number
  visualIntensity: number
}

const TIP_POINTS = new Set([4, 8, 12, 16, 20])
const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  [0, 17],
]
const PALM_MEMBRANE_POINTS = [0, 1, 5, 9, 13, 17]
const UI_UPDATE_INTERVAL_MS = 1000 / 30
const NAV_DRAG_DAMPING = 0.085
const NAV_DELTA_GAIN = 0.36
const NAV_DELTA_DEADZONE = 1.35
const NAV_DELTA_CURVE_EXP = 1.08
const NAV_DELTA_MAX = 6.2

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function smoothValue(previous: number, next: number, alpha: number) {
  return previous + (next - previous) * alpha
}

function selectPrimaryHand(hands: Landmark[][]) {
  if (hands.length === 0) return null
  if (hands.length === 1) return hands[0]

  // Prefer the hand closer to the camera center to reduce accidental hand switching.
  const centered = [...hands].sort((a, b) => {
    const aw = a[0]
    const bw = b[0]
    const da = Math.hypot(aw.x - 0.5, aw.y - 0.5)
    const db = Math.hypot(bw.x - 0.5, bw.y - 0.5)
    return da - db
  })

  return centered[0]
}

function sortHandsByCenter(hands: Landmark[][]) {
  if (hands.length < 2) return hands

  const first = hands[0]
  const second = hands[1]
  const firstCenter = first[0]
  const secondCenter = second[0]
  const firstDistance = Math.hypot(firstCenter.x - 0.5, firstCenter.y - 0.5)
  const secondDistance = Math.hypot(secondCenter.x - 0.5, secondCenter.y - 0.5)

  return firstDistance <= secondDistance ? hands : [second, first]
}

function smoothHands(previous: Landmark[][], next: Landmark[][], alpha: number) {
  if (previous.length !== next.length) return next

  return next.map((hand, handIndex) => {
    const prevHand = previous[handIndex]
    if (!prevHand || prevHand.length !== hand.length) return hand

    return hand.map((point, pointIndex) => {
      const prevPoint = prevHand[pointIndex]
      return {
        x: smoothValue(prevPoint.x, point.x, alpha),
        y: smoothValue(prevPoint.y, point.y, alpha),
        z: smoothValue(prevPoint.z, point.z, alpha),
      }
    })
  })
}

function lineWidthFromDepth(a: OverlayPoint, b: OverlayPoint) {
  const avgZ = (a.z + b.z) / 2
  const depthBoost = clamp(1.4 + -avgZ * 12, 0.7, 2.8)
  return depthBoost
}

function trailsAreEqual(a: TrailPoint[], b: TrailPoint[]) {
  if (a.length !== b.length) return false

  for (let i = 0; i < a.length; i += 1) {
    const left = a[i]
    const right = b[i]
    if (
      left.id !== right.id ||
      Math.abs(left.x - right.x) > 0.15 ||
      Math.abs(left.y - right.y) > 0.15 ||
      Math.abs(left.life - right.life) > 0.02
    ) {
      return false
    }
  }

  return true
}

function handsAreEqual(a: OverlayPoint[][], b: OverlayPoint[][]) {
  if (a.length !== b.length) return false

  for (let handIndex = 0; handIndex < a.length; handIndex += 1) {
    const leftHand = a[handIndex]
    const rightHand = b[handIndex]
    if (leftHand.length !== rightHand.length) return false

    for (let i = 0; i < leftHand.length; i += 1) {
      const left = leftHand[i]
      const right = rightHand[i]
      if (
        Math.abs(left.x - right.x) > 0.25 ||
        Math.abs(left.y - right.y) > 0.25 ||
        Math.abs(left.z - right.z) > 0.02
      ) {
        return false
      }
    }
  }

  return true
}

export function HandTracking({
  targetRef,
  onStatusChange,
  selectedNodeId,
  hoveredNodeId,
  onSelectNode,
  onMoveSelectedNode,
  onThrowSelectedNode,
}: HandTrackingProps) {
  const [status, setStatus] = useState<HandStatus>('initializing')
  const [gesture, setGesture] = useState<GestureMode>('idle')
  const [cursor, setCursor] = useState({ x: 0, y: 0, visible: false })
  const [handPoints, setHandPoints] = useState<OverlayPoint[][]>([])
  const [trails, setTrails] = useState<TrailPoint[]>([])
  const [pulseTime, setPulseTime] = useState(0)
  const [gestureConfidence, setGestureConfidence] = useState(0)
  const [showCalibration, setShowCalibration] = useState(false)
  const [retryToken, setRetryToken] = useState(0)
  const [lastError, setLastError] = useState<string | null>(null)
  const [calibration, setCalibration] = useState<CalibrationConfig>({
    pinchSensitivity: 1,
    zoomSensitivity: 1,
    cursorSmoothing: 0.14,
    landmarkSmoothing: 0.28,
    trailDecay: 0.05,
    visualIntensity: 1,
  })

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const animationRef = useRef<number | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const landmarkerRef = useRef<HandLandmarker | null>(null)
  const handControllerRef = useRef(new HandController())

  const draggingRef = useRef(false)
  const lastCursorRef = useRef({ x: 0, y: 0 })
  const smoothedHandsRef = useRef<Landmark[][]>([])
  const trailIdRef = useRef(0)
  const calibrationRef = useRef(calibration)
  const trailsRef = useRef<TrailPoint[]>([])
  const handPointsRef = useRef<OverlayPoint[][]>([])
  const cursorRef = useRef({ x: 0, y: 0, visible: false })
  const gestureRef = useRef<GestureMode>('idle')
  const gestureConfidenceRef = useRef(0)
  const pulseTimeRef = useRef(0)
  const lastUiCommitRef = useRef(0)
  const activePointerButtonRef = useRef<0 | 2 | null>(null)
  const movingNodeRef = useRef(false)
  const navDragPointRef = useRef<{ x: number; y: number; ready: boolean }>({
    x: 0,
    y: 0,
    ready: false,
  })
  const navHandPointRef = useRef<{ x: number; y: number; ready: boolean }>({
    x: 0,
    y: 0,
    ready: false,
  })
  const hoveredNodeIdRef = useRef<string | null>(hoveredNodeId ?? null)
  const selectedNodeIdRef = useRef<string | null>(selectedNodeId ?? null)
  const selectNodeCallbackRef = useRef(onSelectNode)
  const moveSelectedNodeCallbackRef = useRef(onMoveSelectedNode)
  const throwSelectedNodeCallbackRef = useRef(onThrowSelectedNode)
  const selectionDwellRef = useRef({ nodeId: null as string | null, since: 0, locked: false })
  const nodeMoveSamplesRef = useRef<Array<{ x: number; y: number; t: number }>>([])

  useEffect(() => {
    onStatusChange?.(status)
  }, [status, onStatusChange])

  useEffect(() => {
    calibrationRef.current = calibration
  }, [calibration])

  useEffect(() => {
    hoveredNodeIdRef.current = hoveredNodeId ?? null
  }, [hoveredNodeId])

  useEffect(() => {
    selectedNodeIdRef.current = selectedNodeId ?? null
  }, [selectedNodeId])

  useEffect(() => {
    selectNodeCallbackRef.current = onSelectNode
  }, [onSelectNode])

  useEffect(() => {
    moveSelectedNodeCallbackRef.current = onMoveSelectedNode
  }, [onMoveSelectedNode])

  useEffect(() => {
    throwSelectedNodeCallbackRef.current = onThrowSelectedNode
  }, [onThrowSelectedNode])

  useEffect(() => {
    let cancelled = false
    const handController = handControllerRef.current

    const getInteractionSurface = () => {
      const surface = targetRef.current?.querySelector(
        'canvas',
      ) as HTMLCanvasElement | null

      return surface
    }

    const dispatchPointerEvent = (
      type: 'pointermove' | 'pointerdown' | 'pointerup',
      clientX: number,
      clientY: number,
      options?: {
        button?: 0 | 1 | 2
        buttons?: number
      },
    ) => {
      const surface = getInteractionSurface()
      if (!surface) return

      const button = options?.button ?? 0
      const buttons = options?.buttons ?? 0

      surface.dispatchEvent(
        new PointerEvent(type, {
          clientX,
          clientY,
          pointerId: 1,
          pointerType: 'mouse',
          isPrimary: true,
          pressure: buttons === 0 ? 0 : 0.5,
          bubbles: true,
          cancelable: true,
          composed: true,
          button,
          buttons,
          view: window,
        }),
      )
    }

    const dispatchZoomWheel = (
      clientX: number,
      clientY: number,
      deltaY: number,
    ) => {
      const surface = targetRef.current?.querySelector(
        'canvas',
      ) as HTMLCanvasElement | null
      if (!surface) return

      surface.dispatchEvent(
        new WheelEvent('wheel', {
          clientX,
          clientY,
          deltaY,
          bubbles: true,
          cancelable: true,
          view: window,
        }),
      )
    }

    const releaseDragIfNeeded = () => {
      if (!draggingRef.current) return

      if (movingNodeRef.current) {
        const samples = nodeMoveSamplesRef.current
        const latest = samples[samples.length - 1]
        const baseline = samples.find((sample) => latest.t - sample.t >= 70) ?? samples[0]

        if (latest && baseline) {
          const dt = Math.max((latest.t - baseline.t) / 1000, 0.016)
          const velocityX = (latest.x - baseline.x) / dt
          const velocityY = (latest.y - baseline.y) / dt
          throwSelectedNodeCallbackRef.current?.(velocityX, velocityY)
        }

        nodeMoveSamplesRef.current = []
        movingNodeRef.current = false
        draggingRef.current = false
        activePointerButtonRef.current = null
        navDragPointRef.current.ready = false
        navHandPointRef.current.ready = false
        return
      }

      const current = lastCursorRef.current
      dispatchPointerEvent('pointerup', current.x, current.y, {
        button: activePointerButtonRef.current ?? 0,
        buttons: 0,
      })
      draggingRef.current = false
      activePointerButtonRef.current = null
      navDragPointRef.current.ready = false
      navHandPointRef.current.ready = false
    }

    const syncVisualState = (timestamp: number, force = false) => {
      if (!force && timestamp - lastUiCommitRef.current < UI_UPDATE_INTERVAL_MS) {
        return
      }

      lastUiCommitRef.current = timestamp

      setCursor((prev) => {
        const next = cursorRef.current
        if (
          prev.visible === next.visible &&
          Math.abs(prev.x - next.x) < 0.3 &&
          Math.abs(prev.y - next.y) < 0.3
        ) {
          return prev
        }
        return next
      })

      setHandPoints((prev) =>
        handsAreEqual(prev, handPointsRef.current) ? prev : handPointsRef.current,
      )

      setTrails((prev) =>
        trailsAreEqual(prev, trailsRef.current) ? prev : trailsRef.current,
      )

      setPulseTime(pulseTimeRef.current)
      setGesture((prev) =>
        prev === gestureRef.current ? prev : gestureRef.current,
      )
      setGestureConfidence((prev) => {
        const next = gestureConfidenceRef.current
        return Math.abs(prev - next) < 0.02 ? prev : next
      })
    }

    const initialize = async () => {
      setLastError(null)

      const isLocalhost =
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1'

      if (!window.isSecureContext && !isLocalhost) {
        setStatus('insecure-context')
        setLastError('Secure context required (use HTTPS or localhost).')
        return
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus('unavailable')
        setLastError('mediaDevices.getUserMedia not available in this context.')
        return
      }

      try {
        // First attempt: front camera profile; fallback: any available camera.
        let stream: MediaStream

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

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }

        streamRef.current = stream

        const video = document.createElement('video')
        video.autoplay = true
        video.muted = true
        video.playsInline = true
        video.srcObject = stream
        await video.play()

        videoRef.current = video

        const vision = await import('@mediapipe/tasks-vision')
        const filesetResolver = await vision.FilesetResolver.forVisionTasks(
          '/mediapipe/wasm',
        )

        const handLandmarker = await vision.HandLandmarker.createFromOptions(
          filesetResolver,
          {
            baseOptions: {
              modelAssetPath:
                'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
            },
            numHands: 1,
            runningMode: 'VIDEO',
            minHandDetectionConfidence: 0.52,
            minHandPresenceConfidence: 0.5,
            minTrackingConfidence: 0.45,
          },
        )

        if (cancelled) {
          handLandmarker.close?.()
          return
        }

        landmarkerRef.current = handLandmarker
        setStatus('active')

        const loop = () => {
          if (cancelled || !videoRef.current || !landmarkerRef.current) return

          const result = landmarkerRef.current.detectForVideo(
            videoRef.current,
            performance.now(),
          ) as HandLandmarkerResult
          const now = performance.now()
          const config = calibrationRef.current

          const rawHands = sortHandsByCenter(result.landmarks ?? []).slice(0, 1)
          const hands = smoothHands(
            smoothedHandsRef.current,
            rawHands,
            config.landmarkSmoothing,
          )
          smoothedHandsRef.current = hands
          const landmarks = selectPrimaryHand(hands)

          if (!landmarks) {
            cursorRef.current = { ...cursorRef.current, visible: false }
            handPointsRef.current = []
            gestureRef.current = 'idle'
            gestureConfidenceRef.current = 0
            pulseTimeRef.current = now
            trailsRef.current = trailsRef.current
              .map((item) => ({ ...item, life: item.life - (config.trailDecay + 0.03) }))
              .filter((item) => item.life > 0)
            handController.reset()
            releaseDragIfNeeded()
            syncVisualState(now)
            animationRef.current = requestAnimationFrame(loop)
            return
          }

          const host = targetRef.current
          if (!host) {
            animationRef.current = requestAnimationFrame(loop)
            return
          }

          const rect = host.getBoundingClientRect()
          const frame = handController.update(landmarks, now, {
            viewport: {
              left: rect.left,
              top: rect.top,
              width: rect.width,
              height: rect.height,
            },
            hovered: Boolean(hoveredNodeIdRef.current),
            cursorSmoothing: config.cursorSmoothing,
            pinchSensitivity: config.pinchSensitivity,
            zoomSensitivity: config.zoomSensitivity,
          })

          const relX = frame.cursor.screenX
          const relY = frame.cursor.screenY
          const clientX = rect.left + relX
          const clientY = rect.top + relY

          const overlayHands = hands.map((hand) =>
            hand.map((point) => ({
              x: clamp(1 - point.x, 0, 1) * rect.width,
              y: clamp(point.y, 0, 1) * rect.height,
              z: point.z,
            })),
          )

          lastCursorRef.current = { x: clientX, y: clientY }
          cursorRef.current = { x: relX, y: relY, visible: true }
          handPointsRef.current = overlayHands
          pulseTimeRef.current = now

          const faded = trailsRef.current
            .map((item) => ({ ...item, life: item.life - config.trailDecay }))
            .filter((item) => item.life > 0)

          const additions: TrailPoint[] = overlayHands
            .map((hand, handIndex) => {
              const tip = hand[8]
              if (!tip) return null
              trailIdRef.current += 1
              return {
                id: trailIdRef.current,
                x: tip.x,
                y: tip.y,
                life: 1,
                handIndex,
              }
            })
            .filter((item): item is TrailPoint => Boolean(item))

          trailsRef.current = [...faded, ...additions].slice(-42)
          // Keep hover/select raycasting responsive without dragging camera aggressively.
          dispatchPointerEvent('pointermove', clientX, clientY, {
            button: 0,
            buttons: 0,
          })

          const stabilizedGesture = frame.gesture.state
          gestureRef.current = stabilizedGesture
          gestureConfidenceRef.current = frame.gesture.confidence

          const hoveredNode = hoveredNodeIdRef.current
          const selectionDwell = selectionDwellRef.current
          if (
            hoveredNode &&
            stabilizedGesture !== 'grabbing' &&
            stabilizedGesture !== 'zooming' &&
            stabilizedGesture !== 'clicking'
          ) {
            if (selectionDwell.nodeId !== hoveredNode) {
              selectionDwell.nodeId = hoveredNode
              selectionDwell.since = now
              selectionDwell.locked = false
            } else if (!selectionDwell.locked && now - selectionDwell.since > 360) {
              selectNodeCallbackRef.current?.(hoveredNode)
              selectionDwell.locked = true
            }
          } else {
            selectionDwell.nodeId = hoveredNode
            selectionDwell.since = now
            selectionDwell.locked = false
          }

          if (frame.gesture.clickTriggered) {
            dispatchPointerEvent('pointerdown', clientX, clientY, {
              button: 0,
              buttons: 1,
            })
            dispatchPointerEvent('pointerup', clientX, clientY, {
              button: 0,
              buttons: 0,
            })
          }

          if (stabilizedGesture === 'zooming') {
            releaseDragIfNeeded()
            if (Math.abs(frame.gesture.zoomDelta) > 0.001) {
              dispatchZoomWheel(clientX, clientY, frame.gesture.zoomDelta)
            }
          }

          if (stabilizedGesture === 'grabbing') {
            if (!draggingRef.current) {
              const isSelectedHovered =
                Boolean(selectedNodeIdRef.current) &&
                hoveredNodeIdRef.current === selectedNodeIdRef.current

              if (isSelectedHovered) {
                movingNodeRef.current = true
                moveSelectedNodeCallbackRef.current?.(clientX, clientY)
                nodeMoveSamplesRef.current = [{ x: clientX, y: clientY, t: now }]
              } else {
                activePointerButtonRef.current = 0
                navDragPointRef.current = {
                  x: clientX,
                  y: clientY,
                  ready: true,
                }
                navHandPointRef.current = {
                  x: clientX,
                  y: clientY,
                  ready: true,
                }
                dispatchPointerEvent('pointerdown', clientX, clientY, {
                  button: 0,
                  buttons: 1,
                })
              }

              draggingRef.current = true
            } else {
              if (movingNodeRef.current) {
                moveSelectedNodeCallbackRef.current?.(clientX, clientY)
                const history = nodeMoveSamplesRef.current
                history.push({ x: clientX, y: clientY, t: now })
                while (history.length > 1 && now - history[0].t > 180) {
                  history.shift()
                }
              } else {
                if (!navDragPointRef.current.ready || !navHandPointRef.current.ready) {
                  navDragPointRef.current = {
                    x: clientX,
                    y: clientY,
                    ready: true,
                  }
                  navHandPointRef.current = {
                    x: clientX,
                    y: clientY,
                    ready: true,
                  }
                } else {
                  const deltaX = clientX - navHandPointRef.current.x
                  const deltaY = clientY - navHandPointRef.current.y

                  navHandPointRef.current = {
                    x: clientX,
                    y: clientY,
                    ready: true,
                  }

                  const mapDelta = (delta: number) => {
                    const abs = Math.abs(delta) - NAV_DELTA_DEADZONE
                    if (abs <= 0) return 0
                    const mapped =
                      Math.sign(delta) *
                      Math.pow(abs, NAV_DELTA_CURVE_EXP) *
                      NAV_DELTA_GAIN
                    return clamp(mapped, -NAV_DELTA_MAX, NAV_DELTA_MAX)
                  }

                  const mappedDeltaX = mapDelta(deltaX)
                  const mappedDeltaY = mapDelta(deltaY)

                  if (mappedDeltaX === 0 && mappedDeltaY === 0) {
                    syncVisualState(now)
                    animationRef.current = requestAnimationFrame(loop)
                    return
                  }

                  const targetX = clamp(
                    navDragPointRef.current.x + mappedDeltaX,
                    rect.left,
                    rect.left + rect.width,
                  )
                  const targetY = clamp(
                    navDragPointRef.current.y + mappedDeltaY,
                    rect.top,
                    rect.top + rect.height,
                  )

                  navDragPointRef.current = {
                    x: smoothValue(navDragPointRef.current.x, targetX, NAV_DRAG_DAMPING),
                    y: smoothValue(navDragPointRef.current.y, targetY, NAV_DRAG_DAMPING),
                    ready: true,
                  }
                }

                dispatchPointerEvent('pointermove', navDragPointRef.current.x, navDragPointRef.current.y, {
                  button: 0,
                  buttons: 1,
                })
              }
            }
          } else {
            releaseDragIfNeeded()
          }

          syncVisualState(now)

          animationRef.current = requestAnimationFrame(loop)
        }

        animationRef.current = requestAnimationFrame(loop)
      } catch (error) {
        const errorName =
          error instanceof DOMException ? error.name : 'UnknownError'
        const errorMessage =
          error instanceof Error
            ? error.message
            : 'Unknown camera initialization error'
        setLastError(`${errorName}: ${errorMessage}`)

        const isInUseIssue =
          error instanceof DOMException &&
          (error.name === 'NotReadableError' || error.name === 'AbortError')

        const isPermissionIssue =
          error instanceof DOMException &&
          (error.name === 'NotAllowedError' || error.name === 'SecurityError')

        if (isPermissionIssue) {
          setStatus('permission-denied')
          return
        }

        if (isInUseIssue) {
          setStatus('in-use')
          return
        }

        setStatus('error')
      }
    }

    void initialize()

    return () => {
      cancelled = true

      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current)
      }

      releaseDragIfNeeded()
      landmarkerRef.current?.close?.()

      if (videoRef.current) {
        videoRef.current.pause()
        videoRef.current.srcObject = null
      }

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
      }

      trailsRef.current = []
      handPointsRef.current = []
      cursorRef.current = { x: 0, y: 0, visible: false }
      gestureRef.current = 'idle'
      gestureConfidenceRef.current = 0
      activePointerButtonRef.current = null
      navDragPointRef.current = { x: 0, y: 0, ready: false }
      navHandPointRef.current = { x: 0, y: 0, ready: false }
      handController.reset()

      setHandPoints([])
      setTrails([])
      setGestureConfidence(0)
    }
  }, [targetRef, retryToken])

  const requestCamera = () => {
    setStatus('initializing')
    setRetryToken((prev) => prev + 1)
  }

  const statusText =
    status === 'active'
      ? `CAM ON · ${gesture.toUpperCase()} · ${Math.round(gestureConfidence * 100)}%`
      : 'CAM OFF · MOUSE'

  const cameraHint =
    status === 'permission-denied'
      ? 'Permissao negada. Clique para tentar novamente.'
      : status === 'in-use'
        ? 'Camera em uso por outro app/aba. Feche e tente novamente.'
        : status === 'insecure-context'
          ? 'URL insegura para camera. Use localhost ou HTTPS.'
          : status === 'unavailable'
            ? 'Camera indisponivel neste navegador/dispositivo.'
            : status === 'error'
              ? 'Falha ao iniciar camera. Clique para reiniciar.'
              : status === 'initializing'
                ? 'Iniciando camera...'
                : 'Ative a camera para navegar com a mao.'

  return (
    <div className="pointer-events-none absolute inset-0 z-20">
      <div className="absolute top-4 right-4 rounded-full border border-violet-200/20 bg-black/40 px-3 py-1.5 text-[10px] tracking-[0.2em] text-violet-100/80 uppercase backdrop-blur-sm">
        {statusText}
      </div>

      <div className="absolute top-4 left-4">
        <button
          type="button"
          onClick={() => setShowCalibration((prev) => !prev)}
          className="pointer-events-auto rounded-full border border-violet-200/25 bg-black/45 px-3 py-1.5 text-[10px] tracking-[0.2em] text-violet-100/85 uppercase backdrop-blur-sm transition hover:bg-violet-500/20"
        >
          {showCalibration ? 'Fechar Calibracao' : 'Calibrar Gestos'}
        </button>
      </div>

      {showCalibration && (
        <div className="pointer-events-auto absolute top-14 left-4 z-40 w-[260px] rounded-2xl border border-violet-200/20 bg-black/50 p-3 backdrop-blur-md">
          <p className="mb-2 text-[10px] tracking-[0.18em] text-violet-100/80 uppercase">
            Painel Neural
          </p>

          {[
            {
              label: 'Pinch Sens',
              value: calibration.pinchSensitivity,
              min: 0.7,
              max: 1.4,
              step: 0.05,
              key: 'pinchSensitivity' as const,
            },
            {
              label: 'Zoom Sens',
              value: calibration.zoomSensitivity,
              min: 0.7,
              max: 1.5,
              step: 0.05,
              key: 'zoomSensitivity' as const,
            },
            {
              label: 'Cursor Smooth',
              value: calibration.cursorSmoothing,
              min: 0.06,
              max: 0.4,
              step: 0.01,
              key: 'cursorSmoothing' as const,
            },
            {
              label: 'Hand Smooth',
              value: calibration.landmarkSmoothing,
              min: 0.1,
              max: 0.5,
              step: 0.01,
              key: 'landmarkSmoothing' as const,
            },
            {
              label: 'Trail Decay',
              value: calibration.trailDecay,
              min: 0.02,
              max: 0.12,
              step: 0.005,
              key: 'trailDecay' as const,
            },
            {
              label: 'Visual Intensity',
              value: calibration.visualIntensity,
              min: 0.6,
              max: 1.8,
              step: 0.05,
              key: 'visualIntensity' as const,
            },
          ].map((item) => (
            <label key={item.label} className="mb-2 block">
              <div className="mb-1 flex items-center justify-between text-[10px] text-violet-100/85">
                <span>{item.label}</span>
                <span>{item.value.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={item.min}
                max={item.max}
                step={item.step}
                value={item.value}
                onChange={(event) => {
                  const value = Number(event.target.value)
                  setCalibration((prev) => ({
                    ...prev,
                    [item.key]: value,
                  }))
                }}
                className="w-full accent-violet-300"
              />
            </label>
          ))}
        </div>
      )}

      {status !== 'active' && (
        <div className="absolute top-16 right-4 flex flex-col items-end gap-2">
          <div className="rounded-full border border-violet-200/15 bg-black/35 px-3 py-1.5 text-[10px] tracking-[0.15em] text-violet-100/80 uppercase backdrop-blur-sm">
            {cameraHint}
          </div>
          {(status === 'permission-denied' ||
            status === 'in-use' ||
            status === 'insecure-context' ||
            status === 'error' ||
            status === 'initializing') && (
            <button
              type="button"
              onClick={requestCamera}
              className="pointer-events-auto rounded-full border border-violet-200/25 bg-violet-500/20 px-3 py-1.5 text-[10px] tracking-[0.18em] text-violet-100 uppercase transition hover:bg-violet-500/35"
            >
              {status === 'initializing' ? 'Reiniciar Camera' : 'Ativar Camera'}
            </button>
          )}

          {lastError && (
            <div className="max-w-[360px] rounded-xl border border-red-200/25 bg-black/45 px-3 py-2 text-[10px] tracking-[0.06em] text-red-100/85 backdrop-blur-sm">
              {lastError}
            </div>
          )}
        </div>
      )}

      {status === 'active' && cursor.visible && (
        <>
          <svg className="absolute inset-0 h-full w-full" aria-hidden="true">
            {trails.map((trail) => (
              <circle
                key={trail.id}
                cx={trail.x}
                cy={trail.y}
                r={1.4 + trail.life * 4.2 * calibration.visualIntensity}
                fill={trail.handIndex === 0 ? `rgba(183, 133, 255, ${trail.life * 0.38 * calibration.visualIntensity})` : `rgba(123, 188, 255, ${trail.life * 0.34 * calibration.visualIntensity})`}
              />
            ))}
          </svg>

          {handPoints.length > 0 && (
            <svg className="absolute inset-0 h-full w-full" aria-hidden="true">
              {handPoints.map((hand, handIndex) => (
                <g key={`hand-${handIndex}`}>
                  <polygon
                    points={PALM_MEMBRANE_POINTS.map((idx) => {
                      const p = hand[idx]
                      return `${p.x},${p.y}`
                    }).join(' ')}
                    fill={handIndex === 0 ? 'rgba(168, 118, 255, 0.14)' : 'rgba(120, 178, 255, 0.12)'}
                    stroke={handIndex === 0 ? 'rgba(193, 153, 255, 0.34)' : 'rgba(165, 209, 255, 0.3)'}
                    strokeWidth="0.8"
                    style={{ filter: 'blur(0.3px)' }}
                  />

                  {HAND_CONNECTIONS.map(([from, to]) => {
                    const a = hand[from]
                    const b = hand[to]

                    return (
                      <line
                        key={`line-${handIndex}-${from}-${to}`}
                        x1={a.x}
                        y1={a.y}
                        x2={b.x}
                        y2={b.y}
                        stroke={handIndex === 0 ? 'rgba(224, 198, 255, 0.76)' : 'rgba(178, 222, 255, 0.7)'}
                        strokeWidth={lineWidthFromDepth(a, b) * calibration.visualIntensity}
                      />
                    )
                  })}

                  {hand.map((point, idx) => {
                    const activePulse =
                      TIP_POINTS.has(idx) &&
                      (gesture === 'zooming' ||
                        gesture === 'grabbing' ||
                        gesture === 'clicking')
                    const pulse = activePulse
                      ? 1 + 0.24 * Math.sin(pulseTime / 110 + idx)
                      : 1

                    return (
                      <g key={`pt-${handIndex}-${idx}`}>
                        {TIP_POINTS.has(idx) && (
                          <circle
                            cx={point.x}
                            cy={point.y}
                            r={(6.8 + gestureConfidence * 3.2) * pulse}
                            fill={
                              handIndex === 0
                                ? `rgba(189, 133, 255, ${(0.2 + gestureConfidence * 0.16) * calibration.visualIntensity})`
                                : `rgba(120, 188, 255, ${(0.18 + gestureConfidence * 0.14) * calibration.visualIntensity})`
                            }
                          />
                        )}
                        <circle
                          cx={point.x}
                          cy={point.y}
                          r={(TIP_POINTS.has(idx) ? 3.3 : 2.05) * pulse}
                          fill={
                            TIP_POINTS.has(idx)
                              ? handIndex === 0
                                ? 'rgba(250, 240, 255, 0.97)'
                                : 'rgba(227, 247, 255, 0.95)'
                              : handIndex === 0
                                ? 'rgba(226, 203, 255, 0.84)'
                                : 'rgba(194, 228, 255, 0.82)'
                          }
                        />
                      </g>
                    )
                  })}
                </g>
              ))}
            </svg>
          )}

          <div
            className="absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border border-violet-200/75 bg-violet-300/20 shadow-[0_0_22px_rgba(178,126,255,0.95)]"
            style={{ left: `${cursor.x}px`, top: `${cursor.y}px` }}
          >
            <div className="absolute top-1/2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-violet-100" />
          </div>
        </>
      )}
    </div>
  )
}
