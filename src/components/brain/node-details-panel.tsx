import { typeLabel } from '@/lib/node-type-theme'
import type { BrainNode } from '@/types/brain'

type NodeDetailsPanelProps = {
  node: BrainNode | null
  relatedNodes: BrainNode[]
}

export function NodeDetailsPanel({
  node,
  relatedNodes,
}: NodeDetailsPanelProps) {
  if (!node) {
    return (
      <aside className="brain-card h-full rounded-3xl p-6">
        <h2 className="text-lg font-semibold text-white">Node Intel</h2>
        <p className="mt-3 text-sm text-slate-300">
          Click a node to inspect title, type, tags and graph relationships.
        </p>
        <div className="mt-5 rounded-2xl border border-white/10 bg-white/5 p-4 text-sm text-slate-400">
          Tip: drag to rotate, scroll to zoom, and click nodes to navigate the
          digital brain.
        </div>
      </aside>
    )
  }

  return (
    <aside className="brain-card h-full rounded-3xl p-6">
      <div className="inline-flex rounded-full border border-cyan-300/30 bg-cyan-300/10 px-3 py-1 text-xs tracking-[0.22em] text-cyan-100 uppercase">
        {typeLabel(node.type)}
      </div>
      <h2 className="mt-3 text-2xl font-semibold text-white">{node.title}</h2>
      <p className="mt-3 text-sm leading-relaxed text-slate-200">
        {node.description}
      </p>

      <section className="mt-6">
        <h3 className="text-xs tracking-[0.2em] text-slate-400 uppercase">
          Tags
        </h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {node.tags.map((tag) => (
            <span
              key={tag}
              className="rounded-full border border-cyan-200/25 bg-slate-900/80 px-3 py-1 text-xs text-cyan-50"
            >
              #{tag}
            </span>
          ))}
        </div>
      </section>

      <section className="mt-6">
        <h3 className="text-xs tracking-[0.2em] text-slate-400 uppercase">
          Connections
        </h3>
        <div className="mt-3 space-y-2">
          {relatedNodes.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-white/10 bg-white/5 px-3 py-2"
            >
              <div className="text-sm text-white">{item.title}</div>
              <div className="text-xs text-slate-400">
                {typeLabel(item.type)}
              </div>
            </div>
          ))}
        </div>
      </section>
    </aside>
  )
}
