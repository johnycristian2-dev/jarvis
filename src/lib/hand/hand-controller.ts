import { CursorVirtual } from '@/lib/hand/cursor-virtual'
import { GestureDetector } from '@/lib/hand/gesture-detector'
import type { GestureFrame, Landmark, ViewportRect } from '@/lib/hand/types'

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

export class HandController {
  private readonly cursor = new CursorVirtual()
  private readonly detector = new GestureDetector()

  update(
    landmarks: Landmark[],
    timestamp: number,
    input: {
      viewport: ViewportRect
      hovered: boolean
      cursorSmoothing: number
      pinchSensitivity: number
      zoomSensitivity: number
    },
  ) {
    const indexTip = landmarks[8]

    const normalizedPointer = {
      // Camera mirror correction: invert X to align hand movement with screen cursor.
      x: clamp(1 - indexTip.x, 0, 1),
      y: clamp(indexTip.y, 0, 1),
    }

    const cursor = this.cursor.update(
      normalizedPointer,
      timestamp,
      input.viewport,
      input.cursorSmoothing,
    )

    const gesture: GestureFrame = this.detector.update(landmarks, timestamp, {
      hovered: input.hovered,
      pinchSensitivity: input.pinchSensitivity,
      zoomSensitivity: input.zoomSensitivity,
      clickCooldownMs: 340,
    })

    return {
      cursor,
      gesture,
    }
  }

  reset() {
    this.cursor.reset()
  }
}
