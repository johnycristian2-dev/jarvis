import type { BrainNodeType } from '@/types/brain'

type NodeTheme = {
  color: string
  glow: string
  label: string
  size: number
}

export const NODE_THEME: Record<BrainNodeType, NodeTheme> = {
  note: {
    color: '#b18fff',
    glow: '#d3b8ff',
    label: 'Note',
    size: 7,
  },
  file: {
    color: '#8f7aff',
    glow: '#b3a8ff',
    label: 'File',
    size: 8,
  },
  image: {
    color: '#cf6dff',
    glow: '#e4a9ff',
    label: 'Image',
    size: 9,
  },
  repo: {
    color: '#7364ff',
    glow: '#9a90ff',
    label: 'Repo',
    size: 10,
  },
  concept: {
    color: '#f067ff',
    glow: '#f4a8ff',
    label: 'Concept',
    size: 11,
  },
}

export const typeLabel = (type: BrainNodeType) => NODE_THEME[type].label
