import type { CursorFrame, ScreenPoint, ViewportRect } from '@/lib/hand/types'

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function smoothValue(previous: number, next: number, alpha: number) {
  return previous + (next - previous) * alpha
}

export class CursorVirtual {
  private normalized = { x: 0.5, y: 0.5, ready: false }
  private velocity = { x: 0, y: 0 }
  private previousRaw = { x: 0.5, y: 0.5 }
  private previousTime = 0
  private static readonly RESPONSE_GAIN = 1.18

  update(
    raw: ScreenPoint,
    timestamp: number,
    viewport: ViewportRect,
    smoothing: number,
  ): CursorFrame {
    const rawX = clamp(raw.x, 0, 1)
    const rawY = clamp(raw.y, 0, 1)

    let speed = 0
    if (this.previousTime > 0) {
      const dt = clamp((timestamp - this.previousTime) / 1000, 0.005, 0.06)
      const dx = rawX - this.previousRaw.x
      const dy = rawY - this.previousRaw.y
      this.velocity.x = smoothValue(this.velocity.x, dx / dt, 0.35)
      this.velocity.y = smoothValue(this.velocity.y, dy / dt, 0.35)
      speed = Math.hypot(dx, dy) / dt
    }

    this.previousRaw = { x: rawX, y: rawY }
    this.previousTime = timestamp

    const predictionHorizon = clamp(0.009 + speed * 0.0032, 0.006, 0.024)
    const predictedX = clamp(rawX + this.velocity.x * predictionHorizon, 0, 1)
    const predictedY = clamp(rawY + this.velocity.y * predictionHorizon, 0, 1)

    const adaptiveSmoothing = clamp(
      smoothing + clamp(speed * 0.03, 0, 0.12),
      0.06,
      0.34,
    )

    if (!this.normalized.ready) {
      this.normalized = { x: predictedX, y: predictedY, ready: true }
    } else {
      const targetX = smoothValue(rawX, predictedX, 0.65)
      const targetY = smoothValue(rawY, predictedY, 0.65)
      const deadZone = speed < 0.2 ? 0.0018 : 0.0009

      const movedX = Math.abs(targetX - this.normalized.x) > deadZone
      const movedY = Math.abs(targetY - this.normalized.y) > deadZone

      if (movedX || movedY) {
        const gainedTargetX = clamp(
          this.normalized.x + (targetX - this.normalized.x) * CursorVirtual.RESPONSE_GAIN,
          0,
          1,
        )
        const gainedTargetY = clamp(
          this.normalized.y + (targetY - this.normalized.y) * CursorVirtual.RESPONSE_GAIN,
          0,
          1,
        )

        this.normalized.x = smoothValue(
          this.normalized.x,
          gainedTargetX,
          adaptiveSmoothing,
        )
        this.normalized.y = smoothValue(
          this.normalized.y,
          gainedTargetY,
          adaptiveSmoothing,
        )
      }
    }

    const screenX = this.normalized.x * viewport.width
    const screenY = this.normalized.y * viewport.height

    return {
      normalizedX: this.normalized.x,
      normalizedY: this.normalized.y,
      screenX,
      screenY,
      moved: true,
    }
  }

  reset() {
    this.normalized = { x: 0.5, y: 0.5, ready: false }
    this.velocity = { x: 0, y: 0 }
    this.previousRaw = { x: 0.5, y: 0.5 }
    this.previousTime = 0
  }
}
