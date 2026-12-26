import { taskRole } from './team-routing'
import type { Partner } from './leader-schema'
import { proposal } from './leader-schema'
import type { TeamTask, ProjectTeam } from './project-team'
import { sliceAtCodeUnitLimit as clip } from '../text/surrogate-safe-text-slice'
import { type State, add, record, seat, note } from './leader-engine'
function propose(s: State, t: TeamTask, raw: string, uuid: () => string) {
  const text = raw
    .replace(/\s*TEAM_DONE\s*$/u, '')
    .trim()
    .replace(/^```(?:json)?\s*|\s*```$/gu, '')
  let plan
  try {
    plan = proposal.parse(JSON.parse(text))
  } catch {
    record(s, 'reply', '负责人', clip(text || '未得到可用的完成报告', 1500), t)
    note(s, '没有可验证的结构化计划，未派工。可以继续对话。')
    s.office.active = undefined
    return
  }
  record(s, 'reply', '负责人', plan.reply, t)
  if (!plan.steps.length) {
    s.office.active = undefined
    return
  }
  const partners = t.directive?.partners ?? []
  const roster = [
    ...s.seats.map((x) => ({ botId: x.botId, partner: undefined as Partner | undefined })),
    ...partners.map((partner) => ({ botId: partner.botId, partner }))
  ]
  const primary = plan.steps.flatMap((step, i) => (step.member <= s.seats.length ? [i + 1] : []))
  // A planner may only know the original roster. Never silently discard a requested review.
  partners.forEach((p, i) => {
    const member = s.seats.length + i + 1
    if (!plan.steps.some((v) => v.member === member)) {
      plan.steps.push({
        member,
        title: `协作复核 · ${p.name}`,
        topic: '跨组协作',
        detail: '从本组专业方向审阅主组产物，给出证据、风险及建议，仅向主负责人回传。',
        after: primary,
        review: false
      })
    }
  })
  if (
    s.tasks.length + plan.steps.length + 1 > 64 ||
    plan.steps.some(
      (p, i) =>
        !roster[p.member - 1] ||
        s.seats[p.member - 1]?.access === 'discussion' ||
        p.after.some((n) => n > i) ||
        new Set(p.after).size !== p.after.length
    )
  ) {
    note(s, '人员、依赖或看板容量不满足要求，计划已拒绝。请重新规划。')
    s.office.active = undefined
    return
  }
  const ids: number[] = []
  for (const p of plan.steps) {
    const { botId, partner } = roster[p.member - 1]
    seat(s, botId)
    const item = add(s, uuid, {
      title: p.title,
      detail: p.detail,
      threadId: t.threadId,
      botId,
      status: 'draft',
      dependsOn: p.after.map((n) => ids[n - 1]),
      checkpoint: s.office.policy === 'all' || (s.office.policy === 'select' && p.review),
      directive: { kind: 'step', version: 1, topic: p.topic, partner }
    })
    ids.push(item.id)
    if (partner) {
      record(s, 'route', '负责人', `协作计划 · ${partner.name} · ${partner.role}`, item)
    }
  }
  add(s, uuid, {
    botId: s.office.leader,
    threadId: t.threadId,
    title: '负责人汇总',
    detail: '汇总各项结果，列出证据、未验证项和交付物，向用户简明汇报。不得执行或修改。',
    dependsOn: ids,
    status: 'draft',
    checkpoint: s.office.policy === 'all',
    directive: { kind: 'report', version: 1, topic: '交付' }
  })
  note(s, '等待你确认执行计划')
}
// Run the transition in the same transaction as the task status. Only an owner can promote drafts.
export function transitionTeam(
  team: ProjectTeam,
  t: TeamTask,
  raw: string | undefined,
  uuid: () => string
): ProjectTeam {
  const s = structuredClone({
    ...team,
    tasks: (team.tasks ?? []).map((item) => (item.id === t.id ? t : item))
  })
  if (!s.office || !t.directive || t.workflowRunId !== s.office.active) {
    return s
  }
  const state = s as State
  const task = s.tasks.find((k) => k.id === t.id)!
  const who = taskRole(t, seat(state, t.botId).role)
  if (t.status === 'running') {
    record(state, 'route', who, '开始工作', task)
    return s
  }
  if (t.directive.kind === 'brief') {
    if (t.status === 'done') {
      propose(state, task, raw ?? '', uuid)
    } else {
      task.status = 'failed'
      record(state, 'system', who, '规划未完成，未派工。请检查记录并重试。', task)
      s.office.active = undefined
    }
  } else {
    const text = clip((raw ?? t.result ?? '').replace(/\s*TEAM_DONE\s*$/u, '').trim(), 1500)
    const success = task.status === 'done'
    const needs = task.status === 'verify'
    const isReply = t.directive.kind === 'report' || t.directive.kind === 'note'
    record(
      state,
      isReply ? 'reply' : 'route',
      who,
      isReply
        ? text || '没有收到回复'
        : needs
          ? '产物等待审查'
          : success
            ? task.directive?.partner
              ? '协作意见已回传主负责人'
              : '完成，已提交产物'
            : '执行中断，请检查后处理',
      task
    )
    if (t.directive.kind === 'note' && !success) {
      task.status = 'failed'
      note(state, '补充要求未确认，后续派工保持暂停。请结束计划后重试。')
    }
    if (t.directive.kind === 'report' && success) {
      s.office.active = undefined
      s.office.paused = false
    }
  }
  return s
}
