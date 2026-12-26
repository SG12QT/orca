import { useState } from 'react'
import { ArrowRight, Check, Pause, Play, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { profiles, type Command } from '../../../../shared/bots/pm-schema'
import { capped, type Run } from '../../../../shared/bots/pm-engine'
import type { ProjectTeam } from '../../../../shared/bots/project-team'
export const phases = {
  working: '执行中',
  delivered: '待验收',
  closed: '已验收',
  cancelled: '已停止'
}
const status = {
  draft: '草稿',
  waiting: '等待',
  running: '执行中',
  done: '完成',
  failed: '阻塞',
  verify: '待确认',
  cancelled: '已取消'
}
export function attention(s: ProjectTeam) {
  return (
    s.pm &&
    (s.pm.phase === 'delivered' ||
      (s.pm.phase === 'working' &&
        (s.pm.paused ||
          capped(s.pm) ||
          s.tasks?.some(
            (t) => !t.superseded && ['verify', 'failed', 'cancelled'].includes(t.status)
          ))))
  )
}
export function PmRunView({
  team,
  send,
  raw,
  close,
  saving,
  error
}: {
  team: ProjectTeam
  send: (c: Command) => void
  raw?: () => void
  close?: () => void
  saving?: boolean
  error?: string
}) {
  const [tab, select] = useState('执行流程')
  const [reason, edit] = useState('')
  const [target, pick] = useState<number>()
  const { pm: p, tasks } = team as Run
  const working = p.phase === 'working',
    delivered = p.phase === 'delivered'
  const live = tasks.filter((t) => !t.superseded)
  const done = live.filter((x) => x.status === 'done').length
  const budget = capped(p)
  return (
    <section
      data-pm-phase={p.phase}
      className="min-h-0 min-w-0 flex-1 overflow-auto bg-background text-sm"
    >
      <div className="mx-auto max-w-4xl space-y-4 px-6 py-5">
        <header className="flex flex-wrap items-center gap-2">
          <h1 className="mr-auto text-base font-semibold">
            {close ? '模拟演练' : '项目经理'} ·{' '}
            {working && p.paused
              ? '已暂停'
              : working && attention(team)
                ? '待处理'
                : phases[p.phase]}
          </h1>
          {raw && (
            <Button variant="outline" size="sm" onClick={raw}>
              内部消息与工具审批
            </Button>
          )}
          {close && (
            <Button variant="outline" onClick={close}>
              退出演练
            </Button>
          )}
        </header>
        <div className="whitespace-pre-wrap break-words font-medium">{p.plan.text}</div>
        <div className="text-muted-foreground">{p.plan.answer}</div>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full bg-primary transition-all"
            style={{ width: `${(100 * done) / live.length}%` }}
          />
        </div>
        <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
          <span>
            已完成 {done}/{live.length}
          </span>
          <span>
            调用 {p.used}/{p.calls}
          </span>
          <span>
            已知 Token {p.spent}/{p.tokenLimit || '不限'} · 未上报 {p.unknown} 次
          </span>
          <span>
            {p.writes ? '限定写入' : '只读'} · 并行 {p.parallel}
          </span>
        </div>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <fieldset disabled={saving} className="flex flex-wrap items-center gap-2">
          {working && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => send({ op: p.paused ? 'resume' : 'pause' })}
              >
                {p.paused ? <Play /> : <Pause />}
                {p.paused ? '继续派发' : '暂停派发'}
              </Button>
              <Button size="sm" variant="outline" onClick={() => send({ op: 'stop' })}>
                停止后续派发
              </Button>
              <span className="text-xs text-muted-foreground">已启动步骤将继续收尾</span>
              {budget && (
                <Button size="sm" onClick={() => send({ op: 'extend' })}>
                  追加 8 次调用及 5 万 Token
                </Button>
              )}
            </>
          )}
          {delivered && (
            <Button data-pm-accept size="sm" onClick={() => send({ op: 'accept' })}>
              <Check />
              确认验收
            </Button>
          )}
        </fieldset>
        {(delivered || p.phase === 'closed') && (
          <article className="space-y-2 rounded-xl border p-4">
            <h2 className="font-semibold">PM 交付摘要</h2>
            {live
              .filter((t) => !live.some((x) => x.dependsOn.includes(t.id)))
              .map((t) => (
                <p className="whitespace-pre-wrap break-words" key={t.id}>
                  {t.result?.replace(/TEAM_DONE\s*$/u, '')}
                </p>
              ))}
          </article>
        )}
        <nav className="flex gap-1 border-b pb-2">
          {['执行流程', '交付物', '审计记录'].map((k) => (
            <Button
              key={k}
              size="sm"
              variant={tab === k ? 'secondary' : 'ghost'}
              onClick={() => select(k)}
            >
              {k}
            </Button>
          ))}
        </nav>
        {tab === '审计记录' ? (
          <ol className="space-y-2">
            {p.events.map((e, i) => (
              <li key={i} className="flex gap-4 break-words">
                <time className="shrink-0 text-muted-foreground">
                  {new Date(e.at).toLocaleTimeString()}
                </time>
                {e.note}
              </li>
            ))}
          </ol>
        ) : (
          (tab === '交付物' ? tasks.filter((t) => t.result) : tasks).map((t) => {
            const step = p.plan.steps[t.pmIndex!]
            return (
              <article
                key={t.id}
                className={
                  t.superseded ? 'border-l pl-4 text-muted-foreground' : 'space-y-2 border-l-2 pl-4'
                }
              >
                <div className="flex flex-wrap items-center gap-2">
                  {t.dependsOn.length > 0 && (
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      {t.dependsOn.map((n) => `#${n}`).join(' + ')}
                      <ArrowRight className="size-3.5" />
                    </span>
                  )}
                  <strong>
                    #{t.id} {t.title}
                  </strong>
                  {t.replaces && <span>返工自 #{t.replaces}</span>}
                  <span className="ml-auto rounded-md bg-muted px-2 py-1 text-xs">
                    {t.superseded ? '已替换' : status[t.status]}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {profiles[step.role].model} · {step.write ? '可写' : '只读'} · {t.pmTokens ?? '—'}{' '}
                  Token
                </p>
                <p>{t.detail}</p>
                {t.feedback && <p>返工要求 · {t.feedback}</p>}
                {t.result && (
                  <details open={tab === '交付物' || ['failed', 'verify'].includes(t.status)}>
                    <summary className="cursor-pointer text-xs">查看回执</summary>
                    <p className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-muted p-3">
                      {t.result}
                    </p>
                  </details>
                )}
                {!t.superseded && (working || delivered) && (
                  <fieldset disabled={saving} className="flex flex-wrap gap-2">
                    {t.status === 'verify' && (
                      <Button size="xs" onClick={() => send({ op: 'pass', task: t.id })}>
                        批准此步
                      </Button>
                    )}
                    {['failed', 'cancelled'].includes(t.status) && (
                      <Button size="xs" onClick={() => send({ op: 'retry', task: t.id })}>
                        重试
                      </Button>
                    )}
                    {['verify', 'done'].includes(t.status) && (
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => {
                          pick(t.id === target ? undefined : t.id)
                          edit('')
                        }}
                      >
                        <RotateCcw />
                        退回
                      </Button>
                    )}
                    {target === t.id && (
                      <>
                        <input
                          className="min-w-48 flex-1 rounded-md border bg-background px-2"
                          placeholder="填写返工原因"
                          maxLength={1000}
                          value={reason}
                          onChange={(e) => edit(e.target.value)}
                        />
                        <Button
                          size="xs"
                          disabled={!reason.trim()}
                          onClick={() => send({ op: 'redo', task: t.id, reason })}
                        >
                          重跑本步及下游
                        </Button>
                      </>
                    )}
                  </fieldset>
                )}
              </article>
            )
          })
        )}
      </div>
    </section>
  )
}
