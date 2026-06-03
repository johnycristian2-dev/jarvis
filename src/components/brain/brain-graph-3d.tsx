'use client'

import type { RefObject } from 'react'
import { useEffect, useMemo, useRef } from 'react'
import dynamic from 'next/dynamic'
import type {
  ForceGraphMethods,
  LinkObject,
  NodeObject,
} from 'react-force-graph-3d'

const ForceGraph3D = dynamic(() => import('react-force-graph-3d'), {
  ssr: false,
})
import * as THREE from 'three'
import { NODE_THEME } from '@/lib/node-type-theme'
import type { BrainGraphData, BrainLink, BrainNode } from '@/types/brain'

type GraphNodeObject = NodeObject<BrainNode> & BrainNode
type GraphLinkObject = LinkObject<GraphNodeObject, { strength?: number }>

type BrainGraph3DProps = {
  data: BrainGraphData
  selectedNodeId: string | null
  onNodeClick: (id: string) => void
  onNodeHover?: (id: string | null) => void
  onBackgroundClick?: () => void
  containerRef?: RefObject<HTMLDivElement | null>
  graphRef?: RefObject<ForceGraphMethods<BrainNode, BrainLink> | undefined>
}

function createNodeObject(node: BrainNode, selected: boolean) {
  const theme = NODE_THEME[node.type] ?? NODE_THEME.note
  const radius = selected ? 3.2 : 2.35

  const group = new THREE.Group()

  const core = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 20, 20),
    new THREE.MeshBasicMaterial({
      color: theme.color,
    }),
  )

  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(radius + 1.2, 20, 20),
    new THREE.MeshBasicMaterial({
      color: theme.glow,
      transparent: true,
      opacity: selected ? 0.3 : 0.16,
      side: THREE.DoubleSide,
    }),
  )

  group.add(halo)
  group.add(core)
  return group
}

export function BrainGraph3D({
  data,
  selectedNodeId,
  onNodeClick,
  onNodeHover,
  onBackgroundClick,
  containerRef,
  graphRef,
}: BrainGraph3DProps) {
  const internalGraphRef = useRef<
    ForceGraphMethods<BrainNode, BrainLink> | undefined
  >(undefined)

  const graphData = useMemo(
    () => ({
      nodes: data.nodes,
      links: data.links,
    }),
    [data],
  )

  useEffect(() => {
    const graph = internalGraphRef.current
    if (!graph) return

    if (graphRef) {
      graphRef.current = graph
    }

    const renderer = graph.renderer()
    renderer.setPixelRatio(Math.min(window.devicePixelRatio * 1.15, 2.2))

    graph.d3VelocityDecay(0.22)
    graph.d3AlphaDecay(0.014)
  }, [graphRef])

  return (
    <div
      ref={containerRef}
      className="h-full w-full rounded-[2.1rem] border border-violet-300/18 bg-[#05030a]/35 shadow-[0_0_130px_rgba(141,102,255,0.2)] backdrop-blur-md"
    >
      <ForceGraph3D
        ref={internalGraphRef}
        graphData={graphData}
        rendererConfig={{
          antialias: true,
          alpha: true,
          powerPreference: 'high-performance',
        }}
        backgroundColor="rgba(0,0,0,0)"
        nodeResolution={24}
        linkColor={(link) => {
          const source = link.source as GraphNodeObject | string | number

          if (typeof source === 'string' || typeof source === 'number') {
            return 'rgba(176, 142, 255, 0.62)'
          }

          const sourceType = source.type
          const sourceTheme = sourceType ? NODE_THEME[sourceType] : undefined
          return sourceTheme
            ? `${sourceTheme.glow}aa`
            : 'rgba(176, 142, 255, 0.62)'
        }}
        linkWidth={(link) => {
          const typedLink = link as GraphLinkObject
          const boost = typedLink.strength ?? 0.6
          return selectedNodeId ? boost * 1.1 : boost * 0.6
        }}
        linkOpacity={0.3}
        linkDirectionalParticles={2}
        linkDirectionalParticleSpeed={0.0012}
        linkDirectionalParticleWidth={1.3}
        nodeLabel={() => ''}
        nodeThreeObject={(node) => {
          const n = node as GraphNodeObject
          return createNodeObject(n, n.id === selectedNodeId)
        }}
        nodeRelSize={1}
        onNodeClick={(node) => {
          const clicked = node as GraphNodeObject
          onNodeClick(clicked.id)
        }}
        onNodeHover={(node) => {
          const hovered = node as GraphNodeObject | null
          onNodeHover?.(hovered?.id ?? null)
        }}
        onBackgroundClick={onBackgroundClick}
        warmupTicks={80}
        cooldownTicks={180}
        enableNodeDrag={false}
        showNavInfo={false}
      />
    </div>
  )
}
