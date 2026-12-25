import type { StudioSignal } from '../../../../shared/bots/team-studio'
import type { Bot } from '../../../../shared/bot-types'
import type { TeamEvent } from '../../../../shared/bots/team-audit'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import { totals, type Data } from './usage-audit-data'
import type { TeamTask } from '../../../../shared/bots/project-team'
export const statusText: Record<string, string> = {
  draft: '草稿',
  waiting: '排队',
  running: '执行中',
  failed: '失败',
  verify: '待验收',
  done: '已完成',
  accepted: '已验收',
  cancelled: '已取消'
}
export function taskLabel(t: TeamTask) {
  return t.superseded ? '已返工' : t.paused ? '已暂停' : statusText[t.status]
}

export type Person = { id: string; name: string; agent?: string; model?: string } & Partial<
  Pick<Bot, 'avatar' | 'avatarColor' | 'avatarOutfit' | 'paused'>
>
export type Pulse = {
  group: BotGroup
  updatedAt: number
  members: Person[]
  active: TeamEvent[]
  signals?: StudioSignal[]
  capturedAt?: number
}
export type Vertex = {
  id: string
  label: string
  sub: string
  status: string
  title: string
  events: TeamEvent[]
  tokens?: number
  column: number
  detail?: string
}
export type Edge = {
  from: string
  to: string
  type: '依赖' | '重试' | '返工' | '消息'
  events: TeamEvent[]
}
export type Diagram = { nodes: Vertex[]; edges: Edge[] }
export const seenAt = (at: number) => new Date(at).toLocaleString('zh-CN', { hour12: false })
export function peopleFor(group: BotGroup, people: Person[]) {
  return [
    ...people,
    ...(group.remoteMembers ?? []).map((m) => ({
      id: `remote:${m.environmentId}:${m.botId}`,
      name: `${m.name} · ${m.computer}`,
      agent: m.agent
    }))
  ]
}
export function boardEvents(group: BotGroup, events: TeamEvent[]) {
  const result: TeamEvent[] = []
  let clear = false
  for (const e of events) {
    if (e.kind === 'clear') {
      clear = true
    }
    if (e.task && (!clear || e.run)) {
      result.push(e)
    }
  }
  for (const t of group.team?.tasks ?? []) {
    const key = t.auditId ?? `legacy-${t.id}`
    const current = result.find((e) => e.key === key && statusText[e.kind])
    if (current) {
      continue
    }
    result.unshift({
      kind: t.status,
      key,
      at: group.createdAt,
      groupId: group.id,
      room: group.name,
      workspace: group.teamWorkspace?.id ?? '',
      run: t.workflowRunId,
      workflowName: t.workflowName,
      workflowVersion: t.workflowVersion,
      task: t.id,
      attempt: t.attempt,
      dependsOn: t.dependsOn,
      botId: t.botId,
      title: t.title,
      round: t.round,
      replaces: t.replaces,
      result: t.result,
      paused: t.paused,
      superseded: t.superseded
    })
  }
  return result
}
const keyOf = (e: TeamEvent) => `${e.key}/${e.attempt || 1}`
export function processDiagram(
  records: TeamEvent[],
  people: Person[],
  all: boolean,
  data?: Data
): Diagram {
  const nodes: Vertex[] = [],
    edges: Edge[] = []
  const byId = new Map<string, TeamEvent[]>()
  for (const e of records) {
    const id = keyOf(e)
    const history = byId.get(id) ?? []
    history.push(e)
    byId.set(id, history)
  }
  const heads = Array.from(byId.values()).flatMap(
    (group) => group.find((e) => statusText[e.kind]) ?? []
  )
  heads.sort((a, b) => (a.task ?? 0) - (b.task ?? 0) || (a.attempt ?? 0) - (b.attempt ?? 0))
  const latest = new Map(heads.map((e) => [e.key, e]))
  const last = new Map<number, Vertex>()
  const rows = new Map<string, Data['rows']>()
  for (const r of data?.rows ?? []) {
    if (!r.event) {
      continue
    }
    const id = keyOf(r.event)
    const group = rows.get(id) ?? []
    group.push(r)
    rows.set(id, group)
  }
  for (const e of heads) {
    if (!e.task || (!all && (e.superseded || latest.get(e.key) !== e))) {
      continue
    }
    const id = keyOf(e),
      events = byId.get(id) ?? []
    let column = 0
    function link(n: number, type: Edge['type']) {
      const parent = last.get(n)
      if (!parent) {
        return
      }
      column = Math.max(column, parent.column + 1)
      edges.push({ from: parent.id, to: id, type, events: [] })
    }
    if (all && last.has(e.task)) {
      link(e.task, '重试')
    } else {
      for (const n of e.dependsOn ?? []) {
        link(n, '依赖')
      }
      if (all && e.replaces) {
        link(e.replaces, '返工')
      }
    }
    const who =
      people.find((m) => m.id === e.botId)?.name ?? events.find((v) => v.bot)?.bot ?? '已退出成员'
    const v = {
      id,
      events,
      column,
      label: `#${e.task} ${e.title}`,
      title: who,
      sub: `${who} · 第 ${e.round ?? 1} 版${(e.attempt ?? 0) > 1 ? ` · 尝试 ${e.attempt}` : ''}`,
      status: e.paused ? '已暂停' : statusText[e.kind],
      tokens: totals(rows.get(id) ?? []).total,
      detail: [e.feedback, e.result].filter(Boolean).join('\n')
    }
    last.set(e.task, v)
    nodes.push(v)
  }
  return { nodes, edges }
}
export const linkNames: Record<string, string> = {
  ask: '请求',
  answer: '答复',
  tell: '通知',
  post: '发言',
  mention: '提及',
  remote: '跨主机请求'
}
export function networkDiagram(
  events: TeamEvent[],
  members: Person[],
  owner: boolean,
  active: TeamEvent[]
): Diagram {
  const people = new Map(members.map((m) => [m.id, m]))
  const edges = new Map<string, Edge>()
  const replies = new Set(events.filter((e) => e.kind === 'reply').map((e) => e.operation))
  const busy = new Set(active.map((e) => e.botId))
  for (const e of events) {
    if (e.kind !== 'dispatch' || !e.botId || e.task) {
      continue
    }
    if (!e.senderId && (!owner || !e.link)) {
      continue
    }
    const from = e.senderId ?? 'owner',
      to = e.botId
    if (from === to) {
      continue
    }
    if (!people.has(from)) {
      people.set(from, { id: from, name: e.senderName ?? '我' })
    }
    if (!people.has(to)) {
      people.set(to, { id: to, name: e.bot ?? '成员' })
    }
    const id = JSON.stringify([from, to])
    const edge: Edge = edges.get(id) ?? { from, to, type: '消息', events: [] }
    edge.events.push(e)
    edges.set(id, edge)
    if (!replies.has(e.operation) && active.some((v) => v.operation === e.operation)) {
      busy.add(to)
    }
  }
  const links = [...edges.values()]
  const nodes = [...people.values()].map((p): Vertex => {
    const sent = links.filter((l) => l.from === p.id).flatMap((l) => l.events)
    const received = links.filter((l) => l.to === p.id).flatMap((l) => l.events)
    const history = [...sent, ...received].sort((a, b) => b.at - a.at)
    return {
      id: p.id,
      label: p.name,
      title: p.agent ?? '',
      column: 0,
      status: busy.has(p.id) ? '执行中' : '',
      sub: `发出 ${sent.length} · 收到 ${received.length}`,
      events: history
    }
  })
  return { nodes, edges: links }
}
