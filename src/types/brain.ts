export type BrainNodeType = 'note' | 'file' | 'image' | 'repo' | 'concept'

export type BrainNode = {
  id: string
  title: string
  type: BrainNodeType
  description: string
  tags: string[]
  connections: string[]
  x?: number
  y?: number
  z?: number
  fx?: number
  fy?: number
  fz?: number
  vx?: number
  vy?: number
  vz?: number
}

export type BrainLink = {
  source: string
  target: string
  strength?: number
}

export type BrainGraphData = {
  nodes: BrainNode[]
  links: BrainLink[]
}
