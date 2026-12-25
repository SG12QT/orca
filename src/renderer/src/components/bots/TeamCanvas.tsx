import { useId } from 'react'
import type { Diagram, Edge, Vertex } from './team-graph-data'
import './team-motion.css'

type Point = { x: number; y: number }
const width = 176,
  height = 82
function positions(nodes: Vertex[], net: boolean) {
  const positions = new Map<string, Point>()
  const cols = new Map<number, Vertex[]>()
  if (net) {
    const n = nodes.length,
      rx = n <= 1 ? 0 : Math.max(201, n * 37),
      ry = n <= 2 ? 0 : Math.max(123, n * 20)
    nodes.forEach((v, i) => {
      const angle = (2 * Math.PI * i) / n + (n <= 2 ? 0 : -Math.PI / 2)
      positions.set(v.id, {
        x: width / 2 + 20 + rx * (1 + Math.cos(angle)),
        y: height / 2 + 26 + ry * (1 + Math.sin(angle))
      })
    })
    return { positions, w: width + 40 + 2 * rx, h: height + 52 + 2 * ry }
  }
  for (const v of nodes) {
    const col = cols.get(v.column) ?? []
    col.push(v)
    cols.set(v.column, col)
  }
  const rows = Math.max(1, ...Array.from(cols.values(), (v) => v.length))
  for (const [column, list] of cols) {
    list.forEach((v, i) =>
      positions.set(v.id, {
        x: width / 2 + 22 + column * 245,
        y: height / 2 + 34 + (i + (rows - list.length) / 2) * 117
      })
    )
  }
  return { positions, w: cols.size * 245 - 25, h: rows * 117 + 34 }
}
function route(a: Point, b: Point, edge: Edge) {
  if (edge.type !== '消息') {
    const x = a.x + width / 2,
      y = b.x - width / 2 - 5,
      c = (x + y) / 2
    if (b.x - a.x > 260) {
      const lane = Math.min(a.y, b.y) - height / 2 - 16
      return `M${x},${a.y} C${x + 32},${a.y} ${x},${lane} ${x + 38},${lane} H${y - 38} C${y},${
        lane
      } ${y - 32},${b.y} ${y},${b.y}`
    }
    return `M${x},${a.y} C${c},${a.y} ${c},${b.y} ${y},${b.y}`
  }
  const dx = b.x - a.x,
    dy = b.y - a.y,
    dist = Math.hypot(dx, dy) || 1
  const c = { x: (a.x + b.x) / 2 - (23 * dy) / dist, y: (a.y + b.y) / 2 + (23 * dx) / dist }
  function boundary(p: Point) {
    const dx = c.x - p.x,
      dy = c.y - p.y
    const scale = Math.min((width / 2 + 5) / Math.abs(dx), (height / 2 + 5) / Math.abs(dy))
    return `${p.x + scale * dx},${p.y + scale * dy}`
  }
  return `M${boundary(a)} Q${c.x},${c.y} ${boundary(b)}`
}
export function tint(state: string) {
  if (state === '执行中') {
    return 'text-status-success'
  }
  if (state === '待验收' || state === '已暂停') {
    return 'text-status-warning'
  }
  if (state === '失败') {
    return 'text-destructive'
  }
  return 'text-muted-foreground'
}
export function TeamCanvas({
  diagram,
  net,
  selected,
  pick,
  animate
}: {
  diagram: Diagram
  net: boolean
  selected: string
  pick: (id: string) => void
  animate: boolean
}) {
  const uid = useId().replaceAll(':', '')
  const { nodes, edges } = diagram
  const { positions: points, w, h } = positions(nodes, net)
  const live = new Set(nodes.filter((v) => v.status === '执行中').map((v) => v.id))
  return (
    <div data-team-canvas="" className="max-h-[58vh] overflow-auto rounded-xl border bg-muted/30">
      <div className="relative mx-auto" style={{ width: w, height: h }}>
        <svg
          aria-hidden="true"
          width={w}
          height={h}
          className="pointer-events-none absolute inset-0"
        >
          <defs>
            {['muted-foreground', 'foreground', 'status-success', 'status-warning'].map((color) => (
              <marker
                key={color}
                id={uid + color}
                markerWidth="7"
                markerHeight="7"
                refX="6"
                refY="3"
                markerUnits="userSpaceOnUse"
                orient="auto"
              >
                <path d="M0 0L6 3L0 6Z" fill={`var(--${color})`} />
              </marker>
            ))}
          </defs>
          {edges.map((edge) => {
            const a = points.get(edge.from),
              b = points.get(edge.to)
            if (!a || !b) {
              return null
            }
            const focus = edge.from === selected || edge.to === selected
            const moving = live.has(edge.to)
            const back = edge.type === '返工' || edge.type === '重试'
            const color = moving
              ? 'status-success'
              : back
                ? 'status-warning'
                : focus
                  ? 'foreground'
                  : 'muted-foreground'
            const key = JSON.stringify([edge.from, edge.to, edge.type])
            return (
              <path
                key={key}
                d={route(a, b, edge)}
                fill="none"
                stroke={`var(--${color})`}
                strokeWidth={net ? Math.min(4, 1 + Math.log2(edge.events.length)) : focus ? 2 : 1.5}
                opacity={focus || moving || back ? 1 : net ? 0.32 : 0.7}
                strokeDasharray={moving || back ? '5 5' : undefined}
                className={moving && animate ? 'orca-flow-line' : ''}
                markerEnd={`url(#${uid}${color})`}
              />
            )
          })}
        </svg>
        {nodes.map((v) => {
          const pos = points.get(v.id)
          if (!pos) {
            return null
          }
          const active = live.has(v.id)
          return (
            <button
              type="button"
              key={v.id}
              onClick={() => pick(v.id)}
              aria-pressed={selected === v.id}
              style={{ left: pos.x - width / 2, top: pos.y - height / 2, width, height }}
              className={`absolute flex flex-col justify-center gap-1 rounded-xl border bg-background px-3 text-left text-xs transition-colors hover:bg-accent ${
                selected === v.id
                  ? 'border-foreground ring-1 ring-foreground'
                  : active
                    ? 'border-status-success'
                    : ''
              }`}
            >
              <span className="flex items-center gap-1.5">
                <span
                  className={`size-2 shrink-0 rounded-full ${
                    active
                      ? 'bg-status-success'
                      : v.status === '失败'
                        ? 'bg-destructive'
                        : v.status === '待验收'
                          ? 'bg-status-warning'
                          : 'bg-muted-foreground/50'
                  }${active && animate ? ' motion-safe:animate-pulse' : ''}`}
                />
                <b className="truncate text-sm">{v.label}</b>
              </span>
              <span className="truncate text-muted-foreground">{v.sub}</span>
              <span className={`truncate ${tint(v.status)}`}>
                {v.status || v.title || '未分配'}{' '}
                {v.tokens !== undefined && ` · ${v.tokens.toLocaleString()} Token`}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
