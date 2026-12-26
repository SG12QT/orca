import { taskRole } from '../../../../shared/bots/team-routing'
import { useState } from 'react'
import { CheckCircle2, Circle, Loader2, FileCheck2, Pause, Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { runTasks } from '../../../../shared/bots/leader-engine'
import { seatFor, type ProjectTeam, type TeamTask } from '../../../../shared/bots/project-team'
import type { Order } from '../../../../shared/bots/leader-schema'
import { taskLabel } from './team-graph-data'
export type LeadScope = {
  team: ProjectTeam
  send: (a: Order) => void
  busy: boolean
  demo: boolean
}
export function LeaderPlan({
  team,
  send,
  busy,
  demo,
  open
}: { open: (t: TeamTask) => void } & LeadScope) {
  const tasks = runTasks(team),
    steps = tasks.filter((t) => ['step', 'report'].includes(t.directive?.kind ?? ''))
  const paused = team.office?.paused
  const draft = steps.some((t) => t.status === 'draft')
  const [confirm, ask] = useState(false)
  if (!tasks.length) {
    return null
  }
  const running = tasks.some((t) => t.status === 'running')
  const n = steps.filter((t) => t.status === 'done').length
  return (
    <div data-lead-plan className="rounded-xl border bg-background text-sm">
      <div className="flex items-center justify-between gap-2 p-4">
        <strong>
          {paused
            ? '已暂停新派工'
            : draft
              ? '确认执行计划'
              : !steps.length
                ? '负责人正在评估'
                : '执行进度'}
        </strong>
        {!!steps.length && (
          <span className="text-xs tabular-nums text-muted-foreground">
            {n} / {steps.length} 完成 · 最多 {team.parallelism} 人并行
          </span>
        )}
      </div>
      {steps.map((t) => {
        const Icon =
          t.status === 'done'
            ? CheckCircle2
            : t.status === 'running'
              ? Loader2
              : t.status === 'verify'
                ? FileCheck2
                : Circle
        const review = ['verify', 'failed', 'cancelled'].includes(t.status)
        return (
          <div
            key={t.id}
            data-step={t.id}
            className="flex flex-wrap items-center gap-3 border-t px-4 py-2.5"
          >
            <Icon
              className={
                t.status === 'running'
                  ? 'size-4 motion-safe:animate-spin'
                  : 'size-4 text-muted-foreground'
              }
            />
            <details className="min-w-44 flex-1">
              <summary className="cursor-pointer font-medium">
                #{t.id} {t.title} {t.directive!.version > 1 ? `V${t.directive!.version}` : ''}
              </summary>
              <p className="my-1 whitespace-pre-wrap break-words text-muted-foreground">
                {t.detail}
              </p>
              {t.dependsOn.length > 0 && (
                <span className="text-xs text-muted-foreground">
                  依赖 {t.dependsOn.map((i) => `#${i}`).join('、')}
                </span>
              )}
            </details>
            <span className="text-xs text-muted-foreground">
              {taskRole(t, seatFor(team, t.botId).role)}
            </span>
            {t.directive?.kind === 'step' &&
              !t.replaces &&
              ['waiting', 'draft', 'running'].includes(t.status) && (
                <label className="flex items-center gap-1.5 text-xs">
                  <Checkbox
                    disabled={busy}
                    checked={!!t.checkpoint}
                    onCheckedChange={(v) => send({ op: 'gate', task: t.id, enabled: !!v })}
                  />
                  我审查
                </label>
              )}
            {review || t.status === 'done' ? (
              <Button size="xs" variant={review ? 'default' : 'outline'} onClick={() => open(t)}>
                {review ? (t.status === 'verify' ? '审查产物' : '处理阻塞') : '查看产物'}
              </Button>
            ) : (
              <span className="text-xs">{taskLabel(t)}</span>
            )}
          </div>
        )
      })}
      <div className="flex flex-wrap items-center gap-2 border-t bg-muted/30 px-4 py-3">
        {draft && !paused ? (
          <Button
            size="sm"
            disabled={busy}
            variant="outline"
            className="border-primary/40 font-medium"
            onClick={() => send({ op: 'control', command: 'start' })}
          >
            {demo ? '开始模拟执行' : '确认计划并执行'}
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => send({ op: 'control', command: paused ? 'resume' : 'pause' })}
          >
            {paused ? <Play /> : <Pause />}
            {paused ? '恢复派工' : '暂停新派工'}
          </Button>
        )}
        {confirm ? (
          <>
            <Button
              size="sm"
              variant="destructive"
              disabled={busy || running}
              onClick={() => send({ op: 'control', command: 'cancel' })}
            >
              确认结束
            </Button>
            <Button size="sm" variant="ghost" onClick={() => ask(false)}>
              返回
            </Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" disabled={busy || running} onClick={() => ask(true)}>
            结束计划
          </Button>
        )}
        {paused && running && (
          <span className="text-xs text-muted-foreground">已派发的任务仍在执行</span>
        )}
      </div>
    </div>
  )
}
