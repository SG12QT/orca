import type { TeamTask } from '../../../../shared/bots/project-team'
import { seatFor } from '../../../../shared/bots/project-team'
import { studioRemoteId, type StudioSignal } from '../../../../shared/bots/team-studio'
import type { Pulse, Person } from './team-graph-data'
import { PICKABLE_BOT_MASCOT_IDS, parseBotAvatar } from '../../../../shared/bot-avatar'
export type Actor = Person
export const poses = {
  typing: '执行中',
  review: '审查中',
  thinking: '处理中',
  fixing: '返工中',
  ready: '待验收',
  waiting: '等待中',
  error: '执行失败',
  idle: '空闲',
  paused: '暂停',
  done: '已完成',
  talk: '交流中'
}
export type Pose = keyof typeof poses
export function actors(p: Pulse): Actor[] {
  return [
    ...p.members,
    ...(p.group.remoteMembers ?? []).map((m) => ({
      id: studioRemoteId(m),
      name: `${m.name} · ${m.computer}`,
      agent: m.agent,
      avatar: m.avatar,
      avatarColor: m.avatarColor,
      avatarOutfit: m.avatarOutfit
    }))
  ]
}
export function mascot(person: Actor) {
  const idx =
    Array.from(person.id).reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 65521, 0) %
    PICKABLE_BOT_MASCOT_IDS.length
  const parsed = parseBotAvatar(person.avatar ?? null)
  return parsed?.kind === 'mascot' ? parsed.id : PICKABLE_BOT_MASCOT_IDS[idx]
}
const order: TeamTask['status'][] = [
  'running',
  'verify',
  'failed',
  'waiting',
  'draft',
  'done',
  'cancelled'
]
export function station(p: Pulse, a: Actor) {
  const team = p.group.team
  const seat = seatFor(team, a.id)
  const active = p.active.find((e) => e.botId === a.id)
  const tasks = team?.tasks?.filter((t) => t.botId === a.id && !t.superseded) ?? []
  const current = tasks.toSorted(
    (x, y) => order.indexOf(x.status) - order.indexOf(y.status) || y.id - x.id
  )[0]
  const task = active ? tasks.find((t) => t.id === active.task) : current
  const blocked =
    task?.dependsOn.filter((d) => !team?.tasks?.some((t) => t.id === d && t.status === 'done')) ??
    []
  const working = !!active || task?.status === 'running'
  function pose(): Pose {
    if (working) {
      if (active?.senderId || active?.link === 'remote') {
        return 'talk'
      }
      if (task?.replaces || (task?.attempt ?? 1) > 1) {
        return 'fixing'
      }
      if (!task) {
        return 'thinking'
      }
      if (seat.access === 'review') {
        return 'review'
      }
      return 'typing'
    }
    if (a.paused || task?.paused) {
      return 'paused'
    }
    if (task?.status === 'verify') {
      return 'ready'
    }
    if (task?.status === 'failed') {
      return 'error'
    }
    if (task?.status === 'waiting') {
      return 'waiting'
    }
    if (task?.status === 'done') {
      return 'done'
    }
    return 'idle'
  }
  const state = pose()
  const caption = blocked.length
    ? `等待 ${blocked.map((n) => `#${n}`).join('、')}`
    : task
      ? `#${task.id} ${task.title}`
      : active?.senderName
        ? `来自 ${active.senderName}`
        : active
          ? '团队消息'
          : seat.role
  return { state, task, tasks, active, caption, role: seat.role, working }
}
export type Transfer = {
  id: string
  from: string
  to: string
  at: number
  label: string
  live: boolean
}
export function transfers(p: Pulse) {
  const people = new Set(actors(p).map((a) => a.id))
  const edges: Transfer[] = []
  const keys = new Set<string>()
  const add = (e: StudioSignal, from: string | undefined, label: string) => {
    const to = e.botId,
      id = JSON.stringify([from, to, e.operation ?? e.at])
    if (!to || !from || from === to || !people.has(from) || !people.has(to) || keys.has(id)) {
      return
    }
    keys.add(id)
    const live = p.active.some((a) => a.operation && a.operation === e.operation)
    edges.push({ id, from, to, at: e.at, label, live })
  }
  for (const e of [...p.active, ...(p.signals ?? [])]) {
    if (e.kind !== 'dispatch') {
      continue
    }
    if (e.senderId) {
      add(
        e,
        e.senderId,
        e.link === 'answer'
          ? '答复'
          : e.link === 'mention'
            ? '提及'
            : e.link === 'tell'
              ? '通知'
              : '消息'
      )
    }
    if (!e.task) {
      continue
    }
    const task = p.group.team?.tasks?.find((t) => t.id === e.task && t.auditId === e.key)
    for (const id of task?.dependsOn ?? []) {
      const pre = p.group.team?.tasks?.find((t) => t.id === id && t.status === 'done')
      if (pre) {
        add(e, pre.botId, `交接 #${task?.id}`)
      }
    }
  }
  return edges
}
