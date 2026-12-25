import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import { GitBranch, Network, RefreshCw } from 'lucide-react'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import type { TeamEvent } from '../../../../shared/bots/team-audit'
import { collect, type Data } from './usage-audit-data'
import { TeamCanvas } from './TeamCanvas'
import {
  peopleFor,
  seenAt,
  boardEvents,
  networkDiagram,
  processDiagram,
  linkNames,
  statusText,
  type Person
} from './team-graph-data'
import { TeamActivity } from './TeamActivity'

export default function TeamMap({
  group,
  members,
  active,
  initialRun,
  initialNetwork = false,
  animate = true
}: {
  group: BotGroup
  members: Person[]
  active?: TeamEvent[]
  initialRun?: string
  initialNetwork?: boolean
  animate?: boolean
}) {
  const [state, set] = useState<Data>()
  const [net, network] = useState(initialNetwork)
  const [all, full] = useState(false)
  const [owner, showOwner] = useState(true)
  const [chosen, pick] = useState('')
  const [filter, select] = useState(initialRun ?? '')
  const [tick, refresh] = useState(0)
  const [failed, fail] = useState(false)
  const [busy, wait] = useState(false)
  const { id, hostId, revision } = group
  useEffect(() => {
    const ctl = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function load() {
      if (ctl.signal.aborted) {
        return
      }
      wait(true)
      try {
        const data = await collect(hostId, id, ctl.signal)
        if (!ctl.signal.aborted) {
          set(data)
          fail(false)
        }
      } catch {
        if (!ctl.signal.aborted) {
          fail(true)
        }
      } finally {
        if (!ctl.signal.aborted) {
          wait(false)
          timer = setTimeout(() => void load(), 15000)
        }
      }
    }
    void load()
    return () => {
      ctl.abort()
      clearTimeout(timer)
    }
  }, [id, hostId, revision, tick])
  const events = state?.events ?? []
  const people = peopleFor(group, members)
  const records = boardEvents(group, events)
  const runs = new Map<string, string>()
  for (const e of records) {
    const key = e.run ?? 'board'
    if (!runs.has(key)) {
      runs.set(key, e.run ? `${e.workflowName ?? '工作流'} · ${key.slice(0, 8)}` : '独立看板任务')
    }
  }
  const run = runs.has(filter) ? filter : Array.from(runs.keys())[0]
  const selection = records.filter((e) => (e.run ?? 'board') === run)
  const ended = new Set(events.filter((e) => e.kind === 'reply').map((e) => e.operation))
  const live = active ?? events.filter((e) => e.kind === 'dispatch' && !ended.has(e.operation))
  const diagram = net
    ? networkDiagram(events, people, owner, live)
    : processDiagram(selection, people, all, state)
  const { nodes, edges } = diagram
  const v =
    nodes.find((n) => n.id === chosen) ??
    nodes.find((n) => n.status === '执行中') ??
    nodes.find((n) => n.events.length) ??
    nodes[0]
  const labels = new Map(nodes.map((n) => [n.id, n.label]))
  const first = v?.events.find((e) => statusText[e.kind])
  const related = v ? edges.filter((e) => e.from === v.id || e.to === v.id) : []
  const counts = edges.reduce((n, e) => n + e.events.length, 0)
  const detail = v?.events.find((e) => e.operation && e.link !== 'remote')
  const latest = selection[0]
  return (
    <div className="space-y-3 text-sm" data-team-map="">
      <div className="flex flex-wrap items-center gap-1">
        <Button
          size="sm"
          variant={net ? 'ghost' : 'secondary'}
          onClick={() => {
            network(false)
            pick('')
          }}
        >
          <GitBranch />
          工作流程
        </Button>
        <Button
          size="sm"
          variant={net ? 'secondary' : 'ghost'}
          onClick={() => {
            network(true)
            pick('')
          }}
        >
          <Network />
          交流网络
        </Button>
        <Button
          size="xs"
          variant="ghost"
          className="ml-auto"
          disabled={busy}
          onClick={() => refresh((n) => n + 1)}
        >
          <RefreshCw className={busy ? 'motion-safe:animate-spin' : ''} />
          刷新
        </Button>
      </div>
      {failed || state?.issues.length ? (
        <p role="status" className="text-xs text-status-warning">
          {failed ? '刷新失败，保留上次结果' : state?.issues.join(' · ')}
        </p>
      ) : null}
      {net ? (
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <b>
            {nodes.length} 个节点 · {counts} 次消息派发
          </b>
          <label className="flex items-center gap-1">
            <Checkbox checked={owner} onCheckedChange={(v) => showOwner(v === true)} />
            包含我的消息
          </label>
          <span className="text-muted-foreground">
            箭头指向接收人，线宽表示次数。只统计有明确来源的派发，不推测成员关系。
          </span>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {run && (
            <Select
              value={run}
              onValueChange={(v) => {
                select(v)
                pick('')
              }}
            >
              <SelectTrigger className="max-w-64">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from(runs, ([id, name]) => (
                  <SelectItem key={id} value={id}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button variant={all ? 'ghost' : 'secondary'} size="xs" onClick={() => full(false)}>
            当前进度
          </Button>
          <Button size="xs" variant={all ? 'secondary' : 'ghost'} onClick={() => full(true)}>
            完整历程
          </Button>
          {latest && (
            <span className="text-xs text-muted-foreground">
              第 {Math.max(...selection.map((e) => e.round ?? 1))} 版 · {nodes.length} 个节点 ·
              虚线表示返工、重试或正在传递
            </span>
          )}
        </div>
      )}
      {nodes.length ? (
        <TeamCanvas
          diagram={diagram}
          net={net}
          selected={v?.id ?? ''}
          pick={pick}
          animate={animate}
        />
      ) : (
        <p className="rounded-lg border border-dashed p-6 text-muted-foreground">
          {busy
            ? '正在读取记录…'
            : '这里还没有流程。可从工作流模板生成草稿，或在任务看板创建任务。'}
        </p>
      )}
      {net && !edges.length && (
        <p className="text-xs text-muted-foreground">
          暂无符合条件的交流。升级前未记录来源的历史消息不会补画连线。
        </p>
      )}
      {v && (
        <div className="space-y-2 rounded-lg border p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">{v.label}</h3>
            <span className="text-muted-foreground">
              {v.sub} · {v.status || v.title}
            </span>
          </div>
          {first?.checkpoint && <p>此步骤需要人工验收</p>}
          <div className="flex flex-wrap items-center gap-1">
            {related.map((e) => {
              const out = e.from === v.id,
                peer = out ? e.to : e.from
              return (
                <Button
                  size="xs"
                  variant="outline"
                  key={JSON.stringify([e.from, e.to, e.type])}
                  onClick={() => pick(peer)}
                >
                  {e.type} {out ? '→' : '←'} {labels.get(peer)} {net && ` × ${e.events.length}`}
                </Button>
              )
            })}
          </div>
          {v.detail && (
            <p className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-3">
              {v.detail}
            </p>
          )}
          {detail && <TeamActivity key={detail.operation} hostId={hostId} event={detail} />}
          <div className="max-h-52 divide-y overflow-auto text-xs">
            {v.events.map((e) => (
              <div
                key={[e.operation, e.at, e.kind, e.task, e.attempt, e.paused, e.superseded].join(
                  '/'
                )}
                className="flex flex-wrap gap-2 py-2"
              >
                <span className="text-muted-foreground">{seenAt(e.at)}</span>
                {net ? (
                  <span>
                    {linkNames[e.link ?? 'post']} · {labels.get(e.senderId ?? 'owner')} →{' '}
                    {labels.get(e.botId ?? '')}
                  </span>
                ) : (
                  <span>
                    {e.superseded
                      ? '新版本已生成'
                      : e.paused
                        ? '暂停'
                        : (statusText[e.kind] ?? (e.kind === 'dispatch' ? '派发' : '回复'))}{' '}
                    {e.bot} {e.model}
                  </span>
                )}
                {e.message && (
                  <span className="text-muted-foreground">消息 {e.message.slice(-8)}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
