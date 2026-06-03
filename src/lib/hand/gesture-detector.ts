import type { GestureFrame, InteractionState, Landmark } from '@/lib/hand/types'

const FINGER_PIP_INDEXES = [6, 10, 14, 18] as const
const FINGER_TIP_INDEXES = [8, 12, 16, 20] as const
const MAX_ZOOM_DELTA = 85

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function distance2D(a: Landmark, b: Landmark) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function countExtendedFingers(landmarks: Landmark[], handScale: number) {
  return FINGER_TIP_INDEXES.filter((tipIndex, idx) => {
    const tip = landmarks[tipIndex]
    const pip = landmarks[FINGER_PIP_INDEXES[idx]]
    return pip.y - tip.y > handScale * 0.12
  }).length
}

export class GestureDetector {
  private stableCandidate: InteractionState = 'idle'
  private stableCount = 0
  private stableState: InteractionState = 'idle'

  private pinchStartAt = 0
  private pinchActive = false
  private pinchLock = false
  private lastClickAt = 0

  private previousPinchDistance: number | null = null
  private previousOpenDistance: number | null = null

  update(
    landmarks: Landmark[],
    timestamp: number,
    opts: {
      hovered: boolean
      pinchSensitivity: number
      zoomSensitivity: number
      clickCooldownMs?: number
    },
  ): GestureFrame {
    if (landmarks.length < 21) {
      this.resetTransient()
      return {
        state: 'idle',
        confidence: 0.1,
        zoomDelta: 0,
        clickTriggered: false,
        isGrabActive: false,
      }
    }

    const clickCooldownMs = opts.clickCooldownMs ?? 340

    const thumbTip = landmarks[4]
    const indexTip = landmarks[8]
    const middleTip = landmarks[12]
    const ringTip = landmarks[16]
    const pinkyTip = landmarks[20]
    const wrist = landmarks[0]

    const handScale = Math.max(distance2D(landmarks[5], landmarks[17]), 0.06)
    const extendedFingers = countExtendedFingers(landmarks, handScale)

    const pinchDistance = distance2D(thumbTip, indexTip)
    const pinchRatio = pinchDistance / handScale

    const openDistance = distance2D(indexTip, pinkyTip)
    const openRatio = openDistance / handScale

    const curlAverage =
      (distance2D(indexTip, wrist) +
        distance2D(middleTip, wrist) +
        distance2D(ringTip, wrist) +
        distance2D(pinkyTip, wrist)) /
      4
    const curlRatio = curlAverage / handScale

    const pinchConfidence = clamp((0.39 - pinchRatio) / 0.24, 0, 1)
    const openConfidence =
      extendedFingers >= 4
        ? clamp((extendedFingers - 3) * 0.5 + (openRatio - 0.9), 0, 1)
        : 0
    const grabConfidence =
      extendedFingers <= 1 ? clamp((1.28 - curlRatio) / 0.78, 0, 1) : 0

    const pinched = pinchConfidence > 0.52 / opts.pinchSensitivity
    const opened = openConfidence > 0.42
    const grabbed = grabConfidence > 0.44

    let nextState: InteractionState = opts.hovered ? 'hover' : 'idle'
    let confidence = opts.hovered ? 0.45 : 0.3
    let zoomDelta = 0
    let clickTriggered = false

    if (pinched) {
      nextState = 'zooming'
      confidence = pinchConfidence

      if (!this.pinchActive) {
        this.pinchStartAt = timestamp
      }

      if (this.previousPinchDistance !== null) {
        const delta = pinchDistance - this.previousPinchDistance
        if (Math.abs(delta) > 0.0018 / opts.zoomSensitivity) {
          zoomDelta = -delta * 2500
        }
      }
      this.previousPinchDistance = pinchDistance
      this.pinchActive = true
      this.pinchLock = true
    } else {
      if (this.pinchActive) {
        const heldMs = timestamp - this.pinchStartAt
        const shortClick = heldMs > 45 && heldMs < 260
        const hasCooldown = timestamp - this.lastClickAt > clickCooldownMs
        if (shortClick && hasCooldown) {
          nextState = 'clicking'
          confidence = 0.86
          clickTriggered = true
          this.lastClickAt = timestamp
        }
      }

      this.pinchActive = false
      this.pinchLock = false
      this.previousPinchDistance = null
    }

    if (opened && !pinched) {
      nextState = 'zooming'
      confidence = Math.max(confidence, openConfidence)
      if (this.previousOpenDistance !== null) {
        const delta = openDistance - this.previousOpenDistance
        if (Math.abs(delta) > 0.0022 / opts.zoomSensitivity) {
          zoomDelta = delta * 2100
        }
      }
      this.previousOpenDistance = openDistance
    } else {
      this.previousOpenDistance = null
    }

    if (grabbed && !pinched) {
      nextState = 'grabbing'
      confidence = Math.max(confidence, grabConfidence)
    }

    const stabilized = this.stabilize(nextState)

    return {
      state: stabilized,
      confidence,
      zoomDelta: clamp(zoomDelta, -MAX_ZOOM_DELTA, MAX_ZOOM_DELTA),
      clickTriggered,
      isGrabActive: stabilized === 'grabbing',
    }
  }

  private stabilize(nextState: InteractionState) {
    if (this.stableCandidate === nextState) {
      this.stableCount += 1
    } else {
      this.stableCandidate = nextState
      this.stableCount = 1
    }

    if (this.stableCount >= 3) {
      this.stableState = this.stableCandidate
    }

    return this.stableState
  }

  private resetTransient() {
    this.previousPinchDistance = null
    this.previousOpenDistance = null
    this.pinchActive = false
    this.pinchLock = false
    this.stableCandidate = 'idle'
    this.stableState = 'idle'
    this.stableCount = 0
  }
}
