import { taskRole } from '../../../../shared/bots/team-routing'
import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { callBotRpc } from '@/lib/bot-hosts'
import { seatFor, type TeamTask } from '../../../../shared/bots/project-team'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import type { LeadScope } from './LeaderPlan'
import { taskLabel } from './team-graph-data'
import { botErrorText } from './bot-presentation'

type Result = { body: string; operation?: string; request?: string }
function Output({ task, group, demo }: { task: TeamTask; group: BotGroup; demo: boolean }) {
  const [data, set] = useState<Result>()
  const [error, fail] = useState('')
  const { id, hostId } = group
  const n = task.id,
    post = task.messageId
  useEffect(() => {
    if (demo || !post) {
      return
    }
    let active = true
    void callBotRpc<Result>({ hostId }, 'bots.project.resources', {
      action: 'delivery',
      groupId: id,
      task: n
    })
      .then((d) => {
        if (active) {
          set(d)
        }
      })
      .catch((e) => {
        if (active) {
          fail(botErrorText(e))
        }
      })
    return () => {
      active = false
    }
  }, [demo, post, n, id, hostId, task.status])
  return (
    <article className="min-w-0 flex-1 space-y-3 rounded-lg border p-4">
      <strong>
        {task.title} · V{task.directive?.version}
      </strong>
      <div className="text-xs text-muted-foreground">
        {taskLabel(task)} · #{task.id}
      </div>
      {task.feedback && <div className="rounded-lg bg-muted p-3">修改意见 · {task.feedback}</div>}
      <p className="whitespace-pre-wrap break-words leading-relaxed">
        {data?.body ||
          task.result ||
          (task.status === 'running' ? '正在执行，完整回复将在结束后显示。' : task.detail)}
      </p>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {data?.operation && (
        <details>
          <summary className="cursor-pointer text-xs text-muted-foreground">
            派工原文与操作 ID
          </summary>
          <p className="whitespace-pre-wrap break-all">
            {data.operation}
            {'\n'}
            {data.request}
          </p>
        </details>
      )}
    </article>
  )
}
type Props = LeadScope & {
  group: BotGroup
  run: string
  selected?: number
  open: (t: TeamTask) => void
}
function Review({ t, team, send, busy, group, demo }: Props & { t: TeamTask }) {
  const [reason, tell] = useState('')
  const [compare, toggle] = useState(false)
  const prev = team.tasks?.find((x) => x.id === t.replaces)
  const version = t.directive!.version
  function decide(decision: 'approve' | 'redo') {
    send({ op: 'review', task: t.id, version, decision, reason })
  }
  return (
    <div className="space-y-3">
      {prev && (
        <Button size="xs" variant="outline" onClick={() => toggle(!compare)}>
          {compare ? '收起对比' : '对比上一版'}
        </Button>
      )}
      <div className="flex flex-col gap-3 lg:flex-row">
        {prev && compare && <Output task={prev} group={group} demo={demo} />}
        <Output task={t} group={group} demo={demo} />
      </div>
      {t.workflowRunId === team.office?.active &&
        !t.superseded &&
        ['verify', 'failed', 'cancelled'].includes(t.status) && (
          <>
            <Textarea
              aria-label="审查意见"
              maxLength={900}
              placeholder="写下审查意见，退回时必填"
              value={reason}
              onChange={(e) => tell(e.target.value)}
            />
            <div className="flex items-center gap-2">
              {t.status === 'verify' && (
                <Button size="sm" disabled={busy} onClick={() => decide('approve')}>
                  通过 V{version}
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={busy || !reason.trim()}
                onClick={() => decide('redo')}
              >
                退回重做
              </Button>
              <span className="text-xs text-muted-foreground">只影响依赖此版本的步骤</span>
            </div>
          </>
        )}
      {team.office?.events
        .filter((e) => e.task === t.id && e.kind === 'review')
        .map((e, i) => (
          <p key={i} className="text-xs text-muted-foreground">
            {new Date(e.at).toLocaleString()} · {e.who} · {e.text}
          </p>
        ))}
    </div>
  )
}
export function Artifacts(p: Props) {
  const tasks =
    p.team.tasks?.filter(
      (t) =>
        t.workflowRunId === p.run &&
        ['step', 'report'].includes(t.directive?.kind ?? '') &&
        !!(t.result || t.messageId || t.status === 'failed')
    ) ?? []
  const current =
    tasks.find((t) => t.id === p.selected) ??
    tasks.find((t) => t.status === 'verify' && !t.superseded) ??
    tasks.at(-1)
  if (!current) {
    return <p>本次对话暂无交付产物。成员完成工作后，阶段报告会列在这里。</p>
  }
  return (
    <div className="grid gap-5 text-sm md:grid-cols-[14rem_minmax(0,1fr)]">
      <div className="space-y-1">
        {tasks.map((t) => (
          <button
            type="button"
            onClick={() => p.open(t)}
            key={t.id}
            aria-pressed={t === current}
            className="block w-full rounded-lg px-3 py-2 text-left hover:bg-muted aria-pressed:bg-accent"
          >
            <p className="truncate">
              {t.title} · V{t.directive!.version}
            </p>
            <span className="text-xs text-muted-foreground">
              {taskRole(t, seatFor(p.team, t.botId).role)} · {taskLabel(t)}
            </span>
          </button>
        ))}
      </div>
      <Review {...p} key={current.id} t={current} />
    </div>
  )
}
export function LeaderActivity(p: Props) {
  const [view, choose] = useState('时间线')
  const [filter, pick] = useState('')
  const { team, run } = p
  const tasks = team.tasks?.filter((t) => t.workflowRunId === run && t.directive) ?? []
  const member = view === '按成员'
  const key = (t: TeamTask) => (member ? t.botId : t.directive!.topic)
  const options = [...new Set(tasks.map(key))]
  const events = team.office!.events.filter((e) => e.run === run)
  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap gap-1">
        {['时间线', '按成员', '按主题'].map((v) => (
          <Button
            key={v}
            size="sm"
            variant={v === view ? 'secondary' : 'ghost'}
            onClick={() => {
              choose(v)
              pick('')
            }}
          >
            {v}
          </Button>
        ))}
      </div>
      {view !== '时间线' && (
        <div className="flex flex-wrap gap-2">
          {options.map((k) => (
            <Button
              key={k}
              size="xs"
              variant={k === (filter || options[0]) ? 'default' : 'outline'}
              onClick={() => pick(k)}
            >
              {member ? seatFor(team, k).role : k}
            </Button>
          ))}
        </div>
      )}
      {events.map((e, i) => {
        const t = tasks.find((x) => x.id === e.task)
        if (view !== '时间线' && (!t || key(t) !== (filter || options[0]))) {
          return null
        }
        return (
          <div key={i} className="flex gap-4 border-b pb-4">
            <time className="shrink-0 pt-1 text-xs tabular-nums text-muted-foreground">
              {new Date(e.at).toLocaleTimeString()}
            </time>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <strong>{e.who}</strong>
                {t && (
                  <span className="text-xs text-muted-foreground">
                    #{t.id} · {t.title} · {t.directive?.topic}
                  </span>
                )}
              </div>
              <p className="line-clamp-2 whitespace-pre-line break-words">{e.text}</p>
              {t && (
                <details>
                  <summary className="cursor-pointer text-xs text-muted-foreground">
                    工作记录 · {taskLabel(t)}
                  </summary>
                  <p className="my-2 whitespace-pre-wrap">{e.text}</p>
                  <p className="mb-2 text-xs">
                    {t.dependsOn.map((n) => `#${n}`).join('、') || '负责人'} →{' '}
                    {taskRole(t, seatFor(team, t.botId).role)}
                  </p>
                  <Output task={t} group={p.group} demo={p.demo} />
                </details>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
