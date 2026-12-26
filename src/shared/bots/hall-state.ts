import { createNonSecureContextUuid } from '../identifiers/non-secure-context-uuid'
import type { Hall, Squad } from './hall-schema'
import type { ProjectTeam, TeamTask } from './project-team'
export type State = ProjectTeam & { hall: Hall; tasks: TeamTask[] }
type Kind = NonNullable<TeamTask['hallStep']>['kind']
export function requireState(
  ok: unknown,
  message = '请刷新后检查联合计划、成员和依赖'
): asserts ok {
  if (!ok) {
    throw new Error(message)
  }
}
export function event(s: State, who: string, text: string, task?: number) {
  s.hall.events.push({
    at: Date.now(),
    who,
    text,
    task,
    messageId: task ? s.tasks[task - 1]?.messageId : undefined
  })
}
export function add(
  s: State,
  u: Squad,
  kind: Kind,
  title: string,
  dependsOn: number[] = [],
  detail = '',
  botId = u.lead
) {
  const t: TeamTask = {
    id: s.tasks.length + 1,
    botId,
    hallStep: { kind, unitId: u.id },
    title,
    detail,
    dependsOn,
    status: s.hall.phase === 'approval' ? 'draft' : 'waiting',
    paused: s.hall.paused,
    workflowName: '联合协作',
    workflowRunId: s.hall.id,
    auditId: createNonSecureContextUuid(),
    attempt: 1
  }
  s.tasks.push(t)
  return t
}
export function createHall(text: string, teams: Squad[]): State {
  requireState(
    teams.length > 0 &&
      teams.length <= 12 &&
      new Set(teams.map((t) => t.lead)).size === teams.length,
    '需要为每个组配置独立负责人，最多支持 12 组'
  )
  const roles = new Map(
    teams.flatMap((u) => [
      [u.lead, '团队负责人'] as const,
      ...u.staff.map((p) => [p.botId, p.role] as const)
    ])
  )
  requireState(
    roles.size <= 32 &&
      teams.every((u) => u.staff.every((p) => !teams.some((t) => t.lead === p.botId))),
    '负责人不能兼任其他组的员工，联合成员最多 32 人'
  )
  const s: State = {
    hall: {
      id: createNonSecureContextUuid(),
      text,
      teams,
      created: Date.now(),
      events: [],
      phase: 'bidding'
    },
    tasks: [],
    seats: Array.from(roles, ([botId, role]) => ({
      botId,
      role,
      access: 'review',
      approval: 'ask'
    })),
    parallelism: 3,
    mode: 'execution'
  }
  event(s, '我', text)
  for (const u of teams) {
    add(s, u, 'bid', `适配评估 · ${u.name}`)
  }
  return s
}
export function rank(u: Squad, score: number) {
  const quality = u.accepted ? 6 * (u.firstPass / u.accepted - 0.5) : 0
  return (
    Math.round(
      (score +
        quality -
        Math.min(6, u.load * 2) -
        Math.min(2, u.ms / 3600000) -
        Math.min(2, (u.tokens ?? 0) / 50000)) *
        10
    ) / 10
  )
}
export function replace(
  s: ProjectTeam & { tasks: TeamTask[] },
  target: TeamTask,
  reason: string,
  auto = false
) {
  const ids = new Set([target.id])
  for (const t of s.tasks) {
    if (!t.superseded && t.dependsOn.some((n) => ids.has(n))) {
      ids.add(t.id)
    }
  }
  const chain = s.tasks.filter((t) => ids.has(t.id))
  requireState(
    chain.every((t) => t.status !== 'running') && s.tasks.length + chain.length <= 64,
    '请等待下游停止，或新开需求继续'
  )
  requireState(!auto || (target.round ?? 1) < 3, '连续返工两次，请人工检查后决定是否继续')
  const replacements = new Map<number, number>()
  for (const t of chain) {
    t.superseded = true
    if (t.status === 'waiting') {
      t.status = 'cancelled'
    }
    const next = {
      ...t,
      id: s.tasks.length + 1,
      dependsOn: t.dependsOn.map((n) => replacements.get(n) ?? n),
      pmTokens: undefined,
      hallStep: t.hallStep
        ? { ...t.hallStep, started: undefined, ended: undefined, tokens: undefined }
        : undefined,
      auditId: createNonSecureContextUuid(),
      messageId: undefined,
      round: (t.round ?? 1) + 1,
      attempt: 1,
      paused: s.hall?.paused ?? s.pm?.paused,
      replaces: t.id,
      superseded: false,
      feedback: target === t ? reason : undefined,
      status: 'waiting' as const,
      result: undefined
    }
    replacements.set(t.id, next.id)
    s.tasks.push(next)
  }
}
