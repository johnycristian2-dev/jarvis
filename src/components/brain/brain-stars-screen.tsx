'use client'

import { useMemo, useRef, useState } from 'react'
import type { ForceGraphMethods } from 'react-force-graph-3d'
import { mockBrainGraph } from '@/data/mock-graph'
import { BrainGraph3D } from '@/components/brain/brain-graph-3d'
import { HandTracking } from '@/components/brain/hand-tracking'
import type { BrainGraphData, BrainLink, BrainNode, BrainNodeType } from '@/types/brain'

export function BrainStarsScreen() {
  const graphContainerRef = useRef<HTMLDivElement | null>(null)
  const graphRef = useRef<ForceGraphMethods<BrainNode, BrainLink> | undefined>(undefined)
  const [graphData, setGraphData] = useState<BrainGraphData>(mockBrainGraph)
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    mockBrainGraph.nodes[0]?.id ?? null,
  )
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null)

  const starTypes: BrainNodeType[] = ['note', 'file', 'image', 'repo', 'concept']

  const createStar = () => {
    setGraphData((prev) => {
      const anchor =
        prev.nodes.find((node) => node.id === selectedNodeId) ??
        prev.nodes[0] ??
        null

      if (!anchor) return prev

      const type = starTypes[Math.floor(Math.random() * starTypes.length)]
      const id = `star-${Date.now()}-${Math.floor(Math.random() * 10000)}`
      const suffix = Math.floor(Math.random() * 900 + 100)

      const newNode: BrainNode = {
        id,
        title: `Star ${suffix}`,
        type,
        description: 'Nova estrela criada no cluster quantico interativo.',
        tags: ['quantum', 'star', 'interactive'],
        connections: [anchor.id],
      }

      const nodes = prev.nodes.map((node) => {
        if (node.id !== anchor.id) return node
        return {
          ...node,
          connections: node.connections.includes(id)
            ? node.connections
            : [...node.connections, id],
        }
      })

      const links = [
        ...prev.links,
        {
          source: anchor.id,
          target: id,
          strength: 0.62 + Math.random() * 0.3,
        },
      ]

      setSelectedNodeId(id)
      return {
        nodes: [...nodes, newNode],
        links,
      }
    })
  }

  const selectedNode = useMemo(
    () => graphData.nodes.find((node) => node.id === selectedNodeId) ?? null,
    [graphData.nodes, selectedNodeId],
  )

  const moveSelectedNode = (screenX: number, screenY: number) => {
    if (!selectedNodeId) return

    const graph = graphRef.current
    const camera = graph?.camera()
    const selected = graphData.nodes.find((node) => node.id === selectedNodeId)

    if (!graph || !camera || !selected) return

    const nodeX = selected.x ?? 0
    const nodeY = selected.y ?? 0
    const nodeZ = selected.z ?? 0
    const distance = Math.max(
      Math.hypot(
        camera.position.x - nodeX,
        camera.position.y - nodeY,
        camera.position.z - nodeZ,
      ),
      120,
    )

    const coords = graph.screen2GraphCoords(screenX, screenY, distance)

    setGraphData((prev) => ({
      ...prev,
      nodes: prev.nodes.map((node) =>
        node.id === selectedNodeId
          ? {
              ...node,
              x: coords.x,
              y: coords.y,
              z: coords.z,
              fx: coords.x,
              fy: coords.y,
              fz: coords.z,
            }
          : node,
      ),
    }))

    graph.d3ReheatSimulation()
  }

  const throwSelectedNode = (velocityX: number, velocityY: number) => {
    if (!selectedNodeId) return

    const graph = graphRef.current
    const camera = graph?.camera()
    const selected = graphData.nodes.find((node) => node.id === selectedNodeId)

    if (!graph || !camera || !selected) return

    const speed = Math.hypot(velocityX, velocityY)
    if (speed < 240) {
      setGraphData((prev) => ({
        ...prev,
        nodes: prev.nodes.map((node) =>
          node.id === selectedNodeId
            ? {
                ...node,
                fx: undefined,
                fy: undefined,
                fz: undefined,
              }
            : node,
        ),
      }))
      graph.d3ReheatSimulation()
      return
    }

    const nodeX = selected.x ?? 0
    const nodeY = selected.y ?? 0
    const nodeZ = selected.z ?? 0
    const distance = Math.max(
      Math.hypot(
        camera.position.x - nodeX,
        camera.position.y - nodeY,
        camera.position.z - nodeZ,
      ),
      120,
    )

    const pxToWorld = 0.018
    const deltaX = Math.max(-420, Math.min(420, velocityX * pxToWorld))
    const deltaY = Math.max(-420, Math.min(420, velocityY * pxToWorld))

    const fromScreen = graph.graph2ScreenCoords(nodeX, nodeY, nodeZ)
    const toCoords = graph.screen2GraphCoords(
      fromScreen.x + deltaX,
      fromScreen.y + deltaY,
      distance,
    )

    const impulse = {
      x: (toCoords.x - nodeX) * 0.55,
      y: (toCoords.y - nodeY) * 0.55,
      z: (toCoords.z - nodeZ) * 0.55,
    }

    setGraphData((prev) => ({
      ...prev,
      nodes: prev.nodes.map((node) =>
        node.id === selectedNodeId
          ? {
              ...node,
              fx: undefined,
              fy: undefined,
              fz: undefined,
              vx: impulse.x,
              vy: impulse.y,
              vz: impulse.z,
            }
          : node,
      ),
    }))

    graph.d3ReheatSimulation()
  }

  return (
    <main className="relative h-screen overflow-hidden">
      <div className="pointer-events-none absolute top-[-180px] left-[-150px] h-[420px] w-[420px] rounded-full bg-violet-500/22 blur-3xl" />
      <div className="pointer-events-none absolute right-[-140px] bottom-[-180px] h-[430px] w-[430px] rounded-full bg-indigo-500/20 blur-3xl" />
      <div className="pointer-events-none absolute top-[24%] right-[26%] h-[240px] w-[240px] rounded-full bg-fuchsia-400/12 blur-3xl" />

      <div className="relative z-10 h-full w-full p-3 sm:p-4">
        <div className="relative h-full w-full">
          <BrainGraph3D
            data={graphData}
            selectedNodeId={selectedNodeId}
            onNodeClick={setSelectedNodeId}
            onNodeHover={setHoveredNodeId}
            onBackgroundClick={createStar}
            containerRef={graphContainerRef}
            graphRef={graphRef}
          />

          <HandTracking
            targetRef={graphContainerRef}
            selectedNodeId={selectedNodeId}
            hoveredNodeId={hoveredNodeId}
            onSelectNode={setSelectedNodeId}
            onMoveSelectedNode={moveSelectedNode}
            onThrowSelectedNode={throwSelectedNode}
          />

          <div className="pointer-events-none absolute top-4 left-4 z-30 rounded-full border border-violet-200/20 bg-black/45 px-3 py-1.5 text-[10px] tracking-[0.24em] text-violet-100/95 uppercase backdrop-blur-sm">
            JARVIS STELLAR NAVIGATION
          </div>

          {selectedNode && (
            <div className="pointer-events-none absolute bottom-4 left-4 z-30 rounded-full border border-violet-200/18 bg-black/40 px-3 py-1.5 text-[10px] tracking-[0.2em] text-violet-100/85 uppercase backdrop-blur-sm">
              TARGET: {selectedNode.title}
            </div>
          )}

          <div className="pointer-events-none absolute right-4 bottom-4 z-30 rounded-full border border-violet-200/15 bg-black/35 px-3 py-1.5 text-[10px] tracking-[0.2em] text-violet-100/75 uppercase backdrop-blur-sm">
            PINCH: ZOOM | OPEN HAND: DEPTH | GRAB: FLY THROUGH CONSTELLATIONS
          </div>
        </div>
      </div>
    </main>
  )
}
