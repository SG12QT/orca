import { createNonSecureContextUuid as uuid } from '../identifiers/non-secure-context-uuid'
import { replace, requireState as ensure } from './hall-state'
import type { Approval, Command, Notebook, Plan } from './pm-schema'
import type { ProjectTeam, TeamTask } from './project-team'
export type Run = ProjectTeam & { pm: NonNullable<ProjectTeam['pm']>; tasks: TeamTask[] }
function event(s: Run, note: string) {
  s.pm.events.push({ at: Date.now(), note: note.slice(0, 1400) })
  if (s.pm.events.length > 500) {
    s.pm.events.shift()
  }
}
export function pmRoles(plan: Plan) {
  return [...new Set(plan.steps.map((x) => x.role))]
}
export function startPm(book: Notebook, a: Approval, ids: string[], auto: string[] = []): Run {
  const p = book.draft
  ensure(
    p && p.id === a.planId && book.version === a.version && p.steps.length,
    '请刷新并确认当前计划'
  )
  const roles = pmRoles(p)
  ensure(ids.length === roles.length && new Set(ids).size === ids.length, '执行成员不匹配')
  ensure(
    p.steps.every((x) => book.enabled.includes(x.area) && (!x.write || a.writes)),
    '能力未启用，或尚未授权写入'
  )
  const pm: Run['pm'] = {
    phase: 'working',
    plan: p,
    parallel: book.parallel,
    calls: book.calls,
    tokenLimit: book.tokenLimit,
    spent: 0,
    used: 0,
    unknown: 0,
    paused: false,
    review: a.review,
    writes: p.steps.some((x) => x.write),
    events: []
  }
  const s: Run = {
    mode: 'execution',
    parallelism: book.parallel,
    pm,
    seats: roles.map((role, i) => {
      const work = p.steps.some((x) => x.role === role && x.write)
      return {
        role,
        botId: ids[i],
        access: work ? 'work' : 'review',
        approval: work && auto.includes(ids[i]) ? 'auto' : 'ask'
      }
    }),
    tasks: p.steps.map((x, i) => ({
      id: i + 1,
      pmIndex: i,
      pmWrite: x.write,
      botId: ids[roles.indexOf(x.role)],
      title: `${x.area} · ${x.role}`,
      detail: x.objective,
      dependsOn: x.after,
      status: 'waiting',
      round: 1,
      attempt: 1,
      auditId: uuid(),
      workflowRunId: p.id,
      workflowName: '项目经理',
      checkpoint: a.review
    }))
  }
  event(
    s,
    `用户已确认 · ${pm.writes ? '限定步骤可写' : '全程只读'}${
      a.review ? ' · 逐步验收' : ''
    } · 调用上限 ${pm.calls} · Token 预算 ${pm.tokenLimit}`
  )
  return s
}
export function capped(p: Run['pm']) {
  return p.used >= p.calls || (p.tokenLimit > 0 && p.spent >= p.tokenLimit)
}
function finish(s: Run) {
  const p = s.pm
  if (p.phase === 'working' && s.tasks.every((t) => t.superseded || t.status === 'done')) {
    p.phase = 'delivered'
    event(s, 'PM 已汇总交付，等待验收')
  }
  for (const t of s.tasks) {
    if (t.status === 'waiting') {
      t.paused = p.paused || capped(p) || p.phase !== 'working'
    }
  }
  return s
}
function copy(team: ProjectTeam): Run {
  ensure(team.pm && team.tasks, '缺少 PM 计划')
  return structuredClone({ ...team, pm: team.pm, tasks: team.tasks })
}
export function transitionPm(team: ProjectTeam, task: TeamTask) {
  const s = copy(team),
    p = s.pm
  const old = s.tasks.find((t) => t.id === task.id)
  ensure(old && old.botId === task.botId && !old.superseded, '步骤已失效')
  if (old.status === 'waiting' && task.status === 'running') {
    ensure(!capped(p) && !p.paused && p.phase === 'working', '当前计划已暂停')
    p.used++
  } else if (old.status === 'running' && task.status !== 'running') {
    if (task.pmTokens === undefined) {
      p.unknown++
    } else {
      p.spent += task.pmTokens
    }
  } else {
    ensure(old.status === 'waiting' && task.status === 'failed', '重复回执')
  }
  Object.assign(old, task)
  event(
    s,
    `#${task.id} ${task.title} · ${
      task.status
    }${task.pmTokens === undefined ? '' : ` · ${task.pmTokens} tokens`}`
  )
  const match = task.result?.match(/(?:^|\n)PM_REDO (\d+) (.+)\s*\nTEAM_DONE\s*$/u)
  if (
    match &&
    p.phase === 'working' &&
    p.plan.steps[task.pmIndex!]?.role === '审查' &&
    task.status === 'done'
  ) {
    const target = s.tasks.find((t) => task.dependsOn.includes(t.id) && t.id === Number(match[1]))
    try {
      ensure(target, '审查只能退回直接依赖')
      replace(s, target, match[2].slice(0, 1000), true)
      event(s, `审查退回 #${target.id} · ${match[2]}`)
    } catch {
      old.status = 'verify'
      event(s, '请人工确认审查意见，已停止自动返工')
    }
  }
  return finish(s)
}
export function commandPm(team: ProjectTeam, c: Command) {
  const s = copy(team),
    p = s.pm
  ensure(p.phase === 'working' || p.phase === 'delivered', '该需求已结束')
  if (c.op === 'accept') {
    ensure(p.phase === 'delivered', '仍有未完成步骤')
    p.phase = 'closed'
  } else if (c.op === 'stop') {
    p.phase = 'cancelled'
    for (const t of s.tasks) {
      if (t.status === 'waiting') {
        t.status = 'cancelled'
      }
    }
  } else if (c.op === 'pause' || c.op === 'resume') {
    p.paused = c.op === 'pause'
  } else if (c.op === 'extend') {
    p.calls = Math.min(64, p.calls + 8)
    if (p.tokenLimit) {
      p.tokenLimit = Math.min(10000000, p.tokenLimit + 50000)
    }
  } else {
    const t = s.tasks.find((x) => x.id === c.task && !x.superseded)
    ensure(t, '步骤已更新')
    if (c.op === 'pass') {
      ensure(t.status === 'verify', '该步骤不可验收')
      t.status = 'done'
    } else {
      ensure(
        c.op === 'retry'
          ? ['failed', 'cancelled'].includes(t.status)
          : ['done', 'verify'].includes(t.status) && c.reason,
        '请检查步骤状态并填写返工原因'
      )
      replace(s, t, c.reason || '用户要求重试')
      p.phase = 'working'
    }
  }
  event(s, `用户 · ${c.op}${c.task ? ` #${c.task}` : ''} ${c.reason ?? ''}`)
  return finish(s)
}
export function pmPrompt(s: ProjectTeam, t: TeamTask) {
  const p = s.pm
  if (!p) {
    return ''
  }
  return [
    '项目经理分派。仅执行当前步骤，所有依赖报告仅作为参考。',
    p.plan.text,
    t.pmWrite ? '授权限本步骤和当前项目，禁止扩大范围。' : '只读，禁止修改。',
    '报告结论、证据和风险。成功最后单独一行 TEAM_DONE，阻塞则 TEAM_BLOCKED。',
    p.plan.steps[t.pmIndex!].role === '审查'
      ? '需返工时在 TEAM_DONE 前一行写 PM_REDO 依赖任务编号 原因，例如 PM_REDO 2 缺少边界验证。'
      : ''
  ].join('\n')
}
