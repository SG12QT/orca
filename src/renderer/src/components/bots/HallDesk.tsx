import { HallReport, HallRoom, HallIssue } from './HallReport'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import { useState } from 'react'
import {
  ArrowRight,
  Check,
  Undo2,
  MessagesSquare,
  Pause,
  Play,
  UsersRound,
  GitBranch,
  ClipboardList,
  FileCheck2
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { HallCommand, Hall } from '../../../../shared/bots/hall-schema'
import type { ProjectTeam, TeamTask } from '../../../../shared/bots/project-team'
import { rank } from '../../../../shared/bots/hall-state'
import { HallFlow, status, phases } from './HallFlow'
const tabs = [
  ['联合计划', UsersRound],
  ['负责人会议', MessagesSquare],
  ['执行流程', GitBranch],
  ['交付物', FileCheck2],
  ['审计', ClipboardList]
] as const
type Props = {
  group?: BotGroup
  team: ProjectTeam
  close?: () => void
  send: (c: HallCommand) => void
  saving?: boolean
  error?: string
  raw?: () => void
}
function Scores({ h, tasks }: { h: Hall; tasks: TeamTask[] }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {h.teams.map((u) => {
        const t = tasks.find((x) => x.hallStep?.kind === 'bid' && x.hallStep.unitId === u.id)
        const score = t?.hallStep?.score
        return (
          <article
            key={u.id}
            data-bid={u.id}
            className={
              h.primary === u.id
                ? 'rounded-xl border border-primary/50 bg-muted/40 p-3'
                : 'rounded-xl border p-3'
            }
          >
            <div className="flex items-center gap-2 font-medium">
              {u.name}
              <span className="ml-auto tabular-nums">
                {t?.hallStep?.omitted
                  ? '本轮跳过'
                  : score === undefined
                    ? t && status[t.status]
                    : `${score}/100`}
              </span>
            </div>
            <HallReport key={t?.messageId} task={t} compact />
            <p className="mt-2 text-xs text-muted-foreground">
              在途 {u.load} · 一次通过 {u.firstPass}/{u.accepted}
              {score !== undefined && ` · 综合 ${rank(u, score)}`}
            </p>
            {u.accepted > 0 && (
              <p className="mt-1 text-xs text-muted-foreground">
                平均 {Math.round(u.ms / 1000)} 秒 · {u.tokens ?? '未计量'} tokens
              </p>
            )}
          </article>
        )
      })}
    </div>
  )
}
export function HallDesk({ group, team, send, close, saving, error, raw }: Props) {
  const [tab, pick] = useState<string>('联合计划')
  const [writes, authorize] = useState(false)
  const [review, gate] = useState(false)
  const [reason, type] = useState('')
  const [confirm, stop] = useState(false)
  const h = team.hall!,
    tasks = team.tasks ?? [],
    live = tasks.filter((x) => !x.superseded)
  const primary = h.teams.find((u) => u.id === h.primary)
  const jobs = live.filter((x) => x.hallStep?.kind === 'job')
  const done = jobs.filter((x) => x.status === 'done').length
  const need = jobs.some((x) => x.hallStep?.write)
  const closed = ['closed', 'cancelled'].includes(h.phase)
  const approval = h.phase === 'approval',
    delivery = h.phase === 'delivered'
  const failed = live.filter((x) => x.status === 'failed' && !x.hallStep?.omitted && !closed)
  const checks = live.filter((x) => x.status === 'verify')
  const final = live.find((t) => t.hallStep?.kind === 'final')
  const summary =
    live.findLast((t) => t.hallStep?.kind === 'ratify' && t.status === 'done') ??
    live.findLast((t) => t.hallStep?.kind === 'conference' && t.status === 'done')
  const revise =
    approval ||
    (h.phase === 'planning' && failed.length > 0 && !live.some((t) => t.status === 'running'))
  const owner = (t: TeamTask) => h.teams.find((u) => u.id === t.hallStep?.unitId)
  function redo(t: TeamTask) {
    return (
      <Button
        size="xs"
        variant="outline"
        disabled={!reason.trim()}
        onClick={() => send({ op: 'redo', task: t.id, reason })}
      >
        <Undo2 />
        退回 #{t.id}
      </Button>
    )
  }
  return (
    <HallRoom.Provider value={group}>
      <section
        data-hall-phase={h.phase}
        className="min-h-0 min-w-0 flex-1 overflow-auto bg-background text-sm"
      >
        <div className="mx-auto max-w-5xl space-y-4 px-6 py-5">
          <header className="flex flex-wrap items-center gap-2">
            <h1 className="mr-auto text-base font-semibold">
              {close ? '模拟演练 · ' : '多团队协作 · '}
              {h.paused && !closed ? '已暂停' : phases[h.phase]}
            </h1>
            {raw && (
              <Button variant="outline" size="sm" onClick={raw}>
                原始消息与审批
              </Button>
            )}
            {close && (
              <Button variant="outline" size="sm" onClick={close}>
                退出演练
              </Button>
            )}
            {!closed && (
              <>
                <Button
                  disabled={saving}
                  variant="ghost"
                  size="sm"
                  onClick={() => send({ op: h.paused ? 'resume' : 'pause' })}
                >
                  {h.paused ? <Play /> : <Pause />}
                  {h.paused ? '继续' : '暂停派发'}
                </Button>
                <Button
                  disabled={saving}
                  variant="ghost"
                  size="sm"
                  onClick={() => (confirm ? send({ op: 'cancel' }) : stop(true))}
                >
                  {confirm ? '确认取消后续派发' : '取消'}
                </Button>
              </>
            )}
          </header>
          {close && (
            <p className="text-xs text-muted-foreground">
              仅模拟消息 · 不调用模型或工具，不保存记录
            </p>
          )}
          <div className="ml-auto w-fit max-w-[90%] whitespace-pre-wrap break-words rounded-2xl bg-muted px-4 py-3">
            {h.text}
          </div>
          <div className="space-y-2 leading-6">
            <div className="flex flex-wrap items-center gap-2 font-medium">
              <UsersRound className="size-4" />
              {primary ? `${primary.name} · 主负责人` : '各组负责人正在评估'}
              <span className="ml-auto text-xs text-muted-foreground">
                {jobs.length
                  ? `工作项 ${done} / ${jobs.length}`
                  : `已评估 ${live.filter((t) => t.hallStep?.score != null).length} / ${
                      h.teams.length
                    }`}
              </span>
            </div>
            {final?.status === 'done' || summary ? (
              <HallReport
                key={final?.messageId ?? summary?.messageId}
                task={final?.status === 'done' ? final : summary}
              />
            ) : (
              <p>将结合各组自评、当前在途任务、历史验收、耗时和用量确定牵头组。</p>
            )}
            {live
              .filter((x) => x.hallStep?.omitted)
              .map((x) => (
                <p key={x.id} className="text-xs text-muted-foreground">
                  {x.title} 连续失败，已从本轮协商中排除。
                </p>
              ))}
          </div>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <fieldset disabled={saving} className="space-y-3">
            {failed.map((t) => (
              <HallIssue
                key={t.id}
                task={t}
                send={send}
                canRecover={!!group && h.phase === 'bidding'}
              />
            ))}
            {(revise || delivery || checks.length > 0) && (
              <textarea
                className="w-full rounded-xl border bg-transparent p-3"
                maxLength={900}
                aria-label="反馈"
                placeholder={
                  revise ? '给主负责人补充要求，重新协商…' : '填写退回理由，再选择要返工的工作项…'
                }
                value={reason}
                onChange={(e) => type(e.target.value)}
              />
            )}
            {revise && reason.trim() && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  send({ op: 'revise', reason })
                  type('')
                  authorize(false)
                }}
              >
                交给主负责人重排
              </Button>
            )}
            {checks.map((t) => (
              <div key={t.id} className="space-y-2 rounded-xl border p-4">
                <b>待审查 · {t.title}</b>
                <HallReport task={t} />
                <div className="flex gap-2">
                  <Button size="xs" onClick={() => send({ op: 'pass', task: t.id })}>
                    通过
                  </Button>
                  {redo(t)}
                </div>
              </div>
            ))}
            {delivery && (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" data-hall-accept onClick={() => send({ op: 'accept' })}>
                  <Check />
                  验收交付
                </Button>
                {jobs.map((t) => (
                  <span key={t.id} title={t.title}>
                    {redo(t)}
                  </span>
                ))}
              </div>
            )}
            {approval && (
              <div className="space-y-3 rounded-xl border p-4">
                {jobs.map((t) => (
                  <div key={t.id} className="text-xs leading-5">
                    <b>
                      {owner(t)?.name} · {owner(t)?.staff.find((x) => x.botId === t.botId)?.role} ·{' '}
                      {t.title}
                    </b>
                    <p>{t.detail}</p>
                    <p className="text-muted-foreground">
                      {t.hallStep?.write ? '申请写入' : '只读'} · {t.hallStep?.scope}
                    </p>
                  </div>
                ))}
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  {need && (
                    <label>
                      <input
                        data-hall-writes
                        type="checkbox"
                        checked={writes}
                        onChange={(e) => authorize(e.target.checked)}
                      />{' '}
                      允许按计划申请写入，保留工具审批
                    </label>
                  )}
                  <label>
                    <input
                      type="checkbox"
                      checked={review}
                      onChange={(e) => gate(e.target.checked)}
                    />{' '}
                    我逐项审查
                  </label>
                  <Button
                    data-hall-start
                    className="ml-auto"
                    size="sm"
                    disabled={(need && !writes) || h.paused || !!reason.trim()}
                    onClick={() => send({ op: 'start', writes: need && writes, review })}
                  >
                    确认联合计划
                    <ArrowRight />
                  </Button>
                </div>
              </div>
            )}
          </fieldset>
          <nav className="flex flex-wrap gap-1 border-b pb-2">
            {tabs.map(([name, Icon]) => (
              <Button
                key={name}
                data-hall-tab={name}
                size="sm"
                variant={tab === name ? 'secondary' : 'ghost'}
                onClick={() => pick(name)}
              >
                <Icon />
                {name}
              </Button>
            ))}
          </nav>
          {tab === '联合计划' && (
            <>
              {h.orders?.map((o) => {
                const u = h.teams[o.team - 1]
                return (
                  <div key={u.id} className="border-l-2 pl-4">
                    <b>
                      {u.id === h.primary ? '牵头' : '协作'} · {u.name}
                    </b>
                    　{o.goal}
                    <p className="text-xs text-muted-foreground">
                      {o.after.length
                        ? `接收 ${o.after.map((n) => h.teams[n - 1].name).join('、')} 交付`
                        : '可独立启动'}
                    </p>
                    {jobs
                      .filter((t) => owner(t) === u)
                      .map((t) => (
                        <div className="mt-1 flex items-center gap-2" key={t.id}>
                          <ArrowRight className="size-3" />
                          {u.staff.find((x) => x.botId === t.botId)?.role} · {t.title}
                          <span className="ml-auto text-xs">{status[t.status]}</span>
                        </div>
                      ))}
                  </div>
                )
              })}
              <Scores h={h} tasks={live} />
            </>
          )}
          {tab === '执行流程' && <HallFlow tasks={tasks} hall={h} />}
          {tab === '交付物' &&
            tasks
              .filter((t) => t.result && ['job', 'handoff', 'final'].includes(t.hallStep!.kind))
              .map((t) => (
                <article key={t.id} className="rounded-xl border p-4">
                  <b>
                    #{t.id} {t.title} · {t.superseded ? '历史版本' : status[t.status]}
                  </b>
                  <HallReport task={t} />
                </article>
              ))}
          {(tab === '审计' || tab === '负责人会议') &&
            h.events.map((e, i) => {
              const t = tasks.find((x) => x.id === e.task)
              if (tab === '负责人会议' && t?.hallStep?.kind === 'job') {
                return null
              }
              return (
                <article key={i} className="border-l-2 pl-4">
                  <b>{e.who}</b>{' '}
                  <span className="text-xs text-muted-foreground">
                    {new Date(e.at).toLocaleTimeString()}
                    {t && ` · #${t.id} ${t.title}`}
                  </span>
                  <HallReport task={t} text={e.text} messageId={e.messageId} />
                  {tab === '审计' && t && (
                    <p className="text-xs text-muted-foreground">
                      依赖 {t.dependsOn.join(', ') || '无'} · {t.hallStep?.tokens ?? '未计量'}{' '}
                      tokens · {t.auditId}
                    </p>
                  )}
                </article>
              )
            })}
        </div>
      </section>
    </HallRoom.Provider>
  )
}
