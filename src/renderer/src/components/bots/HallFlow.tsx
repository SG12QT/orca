import type { TeamTask } from '../../../../shared/bots/project-team'
import type { Hall } from '../../../../shared/bots/hall-schema'
export const status = {
  draft: '待确认',
  waiting: '排队',
  running: '进行中',
  done: '已完成',
  verify: '待审查',
  cancelled: '取消',
  failed: '阻塞'
}
export function HallFlow({ tasks, hall }: { tasks: TeamTask[]; hall: Hall }) {
  const depth = new Map<number, number>(),
    rows = new Map<number, number>()
  const nodes = tasks.map((t) => {
    const parents = [...t.dependsOn, ...(t.replaces ? [t.replaces] : [])]
    const level = Math.max(-1, ...parents.map((n) => depth.get(n) ?? 0)) + 1
    depth.set(t.id, level)
    const y = rows.get(level) ?? 0
    rows.set(level, y + 1)
    return { t, parents, x: level * 224 + 10, y: y * 92 + 8 }
  })
  return (
    <div data-hall-flow className="overflow-auto rounded-xl border bg-muted/20 p-2">
      <p className="sticky left-0 py-2 text-xs text-muted-foreground">
        实线表示依赖，虚线表示返工。点击节点查看工作内容。
      </p>
      <div
        className="relative"
        style={{ width: rows.size * 224, height: Math.max(...rows.values()) * 92 + 12 }}
      >
        <svg className="absolute inset-0 size-full" aria-hidden="true">
          {nodes.flatMap((n) =>
            n.parents.map((id) => {
              const parent = nodes.find((p) => p.t.id === id)!
              const x = parent.x + 187,
                y = parent.y + 36
              return (
                <path
                  key={`${id}-${n.t.id}`}
                  d={`M${x} ${y} C${x + 18} ${y} ${n.x - 18} ${n.y + 36} ${n.x} ${n.y + 36}`}
                  className="stroke-muted-foreground/60"
                  strokeDasharray={id === n.t.replaces ? '4 3' : undefined}
                  fill="none"
                />
              )
            })
          )}
        </svg>
        {nodes.map(({ t, x, y }) => (
          <details
            key={t.id}
            className="absolute w-[187px] rounded-lg border bg-background p-2 text-xs shadow-xs open:z-10"
            style={{ left: x, top: y }}
          >
            <summary className="cursor-pointer list-none space-y-1">
              <p className="truncate font-medium">
                #{t.id} {t.title}
              </p>
              <p className="truncate">
                {hall.teams.find((u) => u.id === t.hallStep?.unitId)?.name}
              </p>
              <p
                className={
                  t.status === 'running' ? 'animate-pulse font-semibold' : 'text-muted-foreground'
                }
              >
                {t.hallStep?.omitted ? '本轮跳过' : t.superseded ? '已替换' : status[t.status]} · 第{' '}
                {t.round ?? 1} 轮
              </p>
            </summary>
            <p className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words">
              {t.feedback} {t.detail} {t.result}
            </p>
          </details>
        ))}
      </div>
    </div>
  )
}

export const phases = {
  bidding: '独立评估',
  meeting: '负责人会议',
  planning: '协商分工',
  approval: '等待确认',
  working: '联合执行',
  delivered: '等待验收',
  closed: '已验收',
  cancelled: '已取消'
}
