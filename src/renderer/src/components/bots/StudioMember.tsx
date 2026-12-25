import { useEffect, useState } from 'react'
import { ArrowUpRight, RefreshCw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { callBotRpc } from '@/lib/bot-hosts'
import { openBotGroup } from '@/lib/bot-group-catalog'
import type { StudioDetail } from '../../../../shared/bots/team-studio'
import { StudioAvatar } from './StudioDesk'
import { poses, station, type Actor } from './studio-data'
import { taskLabel, seenAt, type Pulse } from './team-graph-data'
import { TeamActivity } from './TeamActivity'
const fmt = (n: number | undefined) => (n === undefined ? '—' : n.toLocaleString('zh-CN'))
export function StudioMember({ person, p, close }: { person: Actor; p: Pulse; close: () => void }) {
  const { group } = p
  const [detail, set] = useState<StudioDetail>()
  const [error, fail] = useState('')
  const [tick, refresh] = useState(0)
  const [pending, wait] = useState(true)
  const { hostId, id } = group
  const { state, role, task, active, tasks } = station(p, person)
  const liveOperation = active?.operation
  const changed = p.updatedAt
  useEffect(() => {
    const c = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function read() {
      wait(true)
      try {
        const d = await callBotRpc<StudioDetail>(
          { hostId },
          'bots.project.resources',
          { action: 'studioMember', groupId: id, memberId: person.id },
          { timeoutMs: 12000, signal: c.signal, abortableLocal: true }
        )
        if (!c.signal.aborted) {
          set(d)
          fail('')
        }
      } catch {
        if (!c.signal.aborted) {
          fail('暂时无法读取该成员的对话，请检查主机连接或服务版本。')
        }
      } finally {
        if (!c.signal.aborted) {
          wait(false)
          if (liveOperation) {
            timer = setTimeout(() => void read(), 12000)
          }
        }
      }
    }
    void read()
    return () => {
      clearTimeout(timer)
      c.abort()
    }
  }, [id, hostId, person.id, changed, tick, liveOperation])
  const turns = detail?.turns ?? []
  const billed = turns.filter((t) => t.tokens !== undefined)
  const sum = (field: 'tokens' | 'input' | 'output') =>
    billed.length ? billed.reduce((n, t) => n + (t[field] ?? 0), 0) : undefined
  return (
    <aside className="space-y-3 rounded-xl border bg-background p-4 text-sm" data-studio-member="">
      <div className="flex flex-wrap items-center gap-2">
        <StudioAvatar actor={person} small />
        <div className="mr-auto min-w-0">
          <strong className="break-all">
            {person.name} · {poses[state]}
          </strong>
          <p className="break-all text-xs text-muted-foreground">
            {[role, person.agent, active?.model ?? turns[0]?.model ?? person.model]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <Button
          size="xs"
          variant="outline"
          onClick={() =>
            void openBotGroup(
              group,
              task?.threadId ?? active?.threadId ?? turns[0]?.threadId
            ).catch(() => fail('无法打开团队会话'))
          }
        >
          <ArrowUpRight />
          进入对话
        </Button>
        <Button
          size="xs"
          variant="ghost"
          disabled={pending}
          aria-label="更新成员详情"
          onClick={() => refresh((v) => v + 1)}
        >
          <RefreshCw />
        </Button>
        <Button variant="ghost" size="xs" aria-label="关闭成员详情" onClick={close}>
          <X />
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="grid gap-3 @min-[680px]:grid-cols-2">
        <div className="space-y-2">
          <h3 className="font-medium">任务 · {tasks.length}</h3>
          {tasks.length === 0 && (
            <p className="text-xs text-muted-foreground">当前看板没有分配给该成员的任务。</p>
          )}
          <div className="max-h-72 space-y-2 overflow-auto">
            {tasks.map((t) => (
              <details
                key={t.auditId ?? t.id}
                open={task?.id === t.id}
                className="rounded-lg bg-muted/50 px-3 py-2"
              >
                <summary className="cursor-pointer break-all">
                  #{t.id} {t.title} · {taskLabel(t)}
                </summary>
                <p className="mt-2 text-xs text-muted-foreground">
                  {t.workflowName} 第 {t.round ?? 1} 版 · 已尝试 {t.attempt ?? 0} 次
                </p>
                {t.detail && <p className="mt-2 whitespace-pre-wrap break-words">{t.detail}</p>}
                {t.feedback && <p className="mt-2 break-words">返工要求 · {t.feedback}</p>}
                {t.result && <p className="mt-2 whitespace-pre-wrap break-words">{t.result}</p>}
              </details>
            ))}
          </div>
        </div>
        <div className="space-y-2">
          <h3 className="font-medium">最近对话 · 已知用量 {fmt(sum('tokens'))} Token</h3>
          <p className="text-xs text-muted-foreground">
            输入 {fmt(sum('input'))} · 输出 {fmt(sum('output'))} · 本团队最近 {turns.length} 轮中有{' '}
            {billed.length} 轮用量报告
          </p>
          {detail?.meterUnavailable && (
            <p className="text-xs text-status-warning">部分用量暂不可用</p>
          )}
          {!turns.length && (
            <p className="text-xs text-muted-foreground">
              {pending ? '正在读取…' : '近期没有可显示的对话。'}
            </p>
          )}
          <div className="max-h-72 space-y-2 overflow-auto">
            {turns.map((t) => (
              <details key={t.operation} className="rounded-lg border p-2">
                <summary className="cursor-pointer break-all text-xs">
                  {seenAt(t.at)} · {t.sender} · {t.state} · {fmt(t.tokens)} Token
                </summary>
                <div className="mt-2 space-y-2 whitespace-pre-wrap break-words">
                  <p className="rounded-md bg-muted p-2">{t.body || '无文本'}</p>
                  {t.answer && <p>{t.answer}</p>}
                </div>
              </details>
            ))}
          </div>
          {active && active.link !== 'remote' && (
            <TeamActivity key={active.operation} hostId={hostId} event={active} />
          )}
        </div>
      </div>
    </aside>
  )
}
