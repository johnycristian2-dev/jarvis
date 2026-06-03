export type Landmark = {
  x: number
  y: number
  z: number
}

export type ScreenPoint = {
  x: number
  y: number
}

export type ViewportRect = {
  left: number
  top: number
  width: number
  height: number
}

export type InteractionState =
  | 'idle'
  | 'hover'
  | 'grabbing'
  | 'zooming'
  | 'clicking'

export type CursorFrame = {
  normalizedX: number
  normalizedY: number
  screenX: number
  screenY: number
  moved: boolean
}

export type GestureFrame = {
  state: InteractionState
  confidence: number
  zoomDelta: number
  clickTriggered: boolean
  isGrabActive: boolean
}
