import { bid, meeting, plan, reportBack, type HallCommand } from './hall-schema'
import type { ProjectTeam, TeamTask } from './project-team'
import { add, event, requireState, replace, rank, type State } from './hall-state'
function drafts(s: State) {
  const h = s.hall
  h.phase = 'approval'
  const receipts = new Map<number, number>()
  for (const o of h.orders!) {
    const u = h.teams[o.team - 1]
    const p = s.tasks.find(
      (t) => !t.superseded && t.hallStep?.kind === 'plan' && t.hallStep.unitId === u.id
    )!
    const jobs: number[] = []
    for (const j of p.hallStep!.jobs!) {
      const deps = [
        p.id,
        ...o.after.map((n) => receipts.get(n)!),
        ...j.after.map((n) => jobs[n - 1])
      ]
      const t = add(s, u, 'job', j.title, deps, j.detail, u.staff[j.member - 1].botId)
      Object.assign(t.hallStep!, { write: j.write, scope: j.scope })
      jobs.push(t.id)
    }
    receipts.set(o.team, add(s, u, 'handoff', `组内验收 · ${u.name}`, jobs).id)
  }
  add(
    s,
    h.teams.find((u) => u.id === h.primary)!,
    'final',
    '主负责人联合交付',
    [...receipts.values()]
  )
}
function earlier(after: number[], ids: number[]) {
  requireState(
    new Set(after).size === after.length && after.every((n) => ids.includes(n)),
    '只能依赖已列出的上游，不能重复依赖'
  )
}
function progress(s: State, t: TeamTask, raw: string) {
  const h = s.hall,
    step = t.hallStep!,
    u = h.teams.find((x) => x.id === step.unitId)!
  const active = s.tasks.filter((x) => !x.superseded && x.hallStep?.kind === step.kind)
  const all = active.every((x) => x.status === 'done')
  const body = raw.replace(/\s*TEAM_DONE\s*$/u, '').trim()
  const data =
    step.kind === 'job'
      ? undefined
      : JSON.parse(body.replace(/^\x60{3}(?:json)?|\x60{3}$/gu, '').trim())
  switch (step.kind) {
    case 'bid': {
      const b = bid.parse(data)
      step.score = b.score
      t.result = b.message
      if (all) {
        const value = (a: TeamTask) =>
          rank(
            h.teams.find((x) => x.id === a.hallStep!.unitId)!,
            a.hallStep!.score!
          )
        h.primary = active.sort((a, b) => value(b) - value(a))[0].hallStep!.unitId
        const primary = h.teams.find((x) => x.id === h.primary)!
        h.phase = 'meeting'
        event(s, '负责人会议', `综合适配、负载与历史表现，由${primary.name}牵头`)
        add(
          s,
          primary,
          'conference',
          '主持联合会议',
          active.map((a) => a.id)
        )
      }
      break
    }
    case 'conference': {
      const m = meeting.parse(data),
        seen: number[] = []
      requireState(
        m.orders.some((o) => h.teams[o.team - 1]?.id === h.primary),
        '计划必须包含主组'
      )
      for (const o of m.orders) {
        requireState(h.teams[o.team - 1] && !seen.includes(o.team))
        earlier(o.after, seen)
        seen.push(o.team)
      }
      requireState(s.tasks.length + m.orders.length * 5 + 2 <= 64, '计划已达到上限，请新开需求')
      h.orders = m.orders
      t.result = m.message
      h.phase = 'planning'
      for (const o of m.orders) {
        add(
          s,
          h.teams[o.team - 1],
          'plan',
          `组内分派 · ${h.teams[o.team - 1].name}`,
          [t.id],
          o.goal
        )
      }
      break
    }
    case 'plan': {
      const p = plan.parse(data)
      p.jobs.forEach((j, i) => {
        const member = u.staff[j.member - 1]
        requireState(member && (!j.write || member.executor), '执行岗位无写入资格或成员编号错误')
        earlier(
          j.after,
          p.jobs.slice(0, i).map((_, k) => k + 1)
        )
      })
      step.jobs = p.jobs
      t.result = p.message
      if (all && !s.tasks.some((x) => !x.superseded && x.hallStep?.kind === 'ratify')) {
        add(
          s,
          h.teams.find((x) => x.id === h.primary)!,
          'ratify',
          '联合计划复核',
          active.map((x) => x.id)
        )
      }
      break
    }
    case 'ratify': {
      const r = reportBack.parse(data)
      t.result = r.message
      if (r.redo) {
        const p = s.tasks.find((x) => t.dependsOn.includes(x.id) && x.id === r.redo)
        requireState(p, '请退回本轮实际分派编号')
        replace(s, p, r.message.slice(0, 900), true)
      } else {
        requireState(s.tasks.length + h.orders!.length * 4 + 1 <= 64, '请新开需求继续')
        drafts(s)
      }
      break
    }
    case 'job':
      requireState(body, '缺少交付物')
      t.result = body.slice(-1600)
      break
    default: {
      const r = reportBack.parse(data)
      t.result = r.message
      if (r.redo) {
        const job = s.tasks.find(
          (x) =>
            x.id === r.redo && !x.superseded && x.hallStep?.kind === 'job' && x.status === 'done'
        )
        requireState(
          job && (step.kind === 'final' || job.hallStep?.unitId === u.id),
          '返工目标不属于此次验收'
        )
        replace(s, job, r.message.slice(0, 900), true)
      } else if (step.kind === 'final') {
        h.phase = 'delivered'
      }
    }
  }
  event(
    s,
    step.kind === 'job'
      ? `${u.name} · ${u.staff.find((p) => p.botId === t.botId)?.role}`
      : `${u.name}负责人`,
    t.result!,
    t.id
  )
}
export function transitionHall(team: ProjectTeam, task: TeamTask, raw?: string): State {
  const next = structuredClone(team) as State
  const t = next.tasks[task.id - 1]
  Object.assign(t, structuredClone(task))
  if (t.status === 'running') {
    t.hallStep!.started = Date.now()
    return next
  }
  t.hallStep!.ended = Date.now()
  if (next.hall.phase === 'cancelled') {
    return next
  }
  if (
    t.status === 'done' ||
    (t.status === 'verify' && t.checkpoint && raw?.trimEnd().endsWith('TEAM_DONE'))
  ) {
    try {
      progress(next, t, raw ?? '')
      return next
    } catch (e) {
      t.result = `回复格式或分工无效，请检查原始消息。${String(e)}`.slice(0, 900)
    }
  }
  t.status = 'failed'
  event(next, '调度', t.result || '请检查回复与完成标志', t.id)
  return next
}
export function commandHall(team: ProjectTeam, c: HallCommand): State {
  const s = structuredClone(team) as State,
    h = s.hall
  requireState(h && !['closed', 'cancelled'].includes(h.phase))
  const live = s.tasks.filter((t) => !t.superseded)
  const t = 'task' in c ? live.find((x) => x.id === c.task) : undefined
  let msg = ''
  switch (c.op) {
    case 'start':
      requireState(
        h.phase === 'approval' && (c.writes || !live.some((x) => x.hallStep?.write)),
        '请确认写入范围或要求重新分工'
      )
      h.authorized = c.writes
      h.phase = 'working'
      for (const x of live) {
        if (x.status === 'draft') {
          x.status = 'waiting'
          x.checkpoint = c.review && x.hallStep?.kind === 'job'
        }
      }
      msg =
        (c.writes ? '允许按计划申请写入' : '只读执行') + (c.review ? '，逐项审查' : '，组长验收')
      break
    case 'revise':
      requireState(
        h.phase === 'approval' ||
          (h.phase === 'planning' && !live.some((x) => x.status === 'running'))
      )
      for (const x of live) {
        if (x.hallStep?.kind !== 'bid') {
          x.superseded = true
          if (x.status !== 'done') {
            x.status = 'cancelled'
          }
        }
      }
      h.phase = 'meeting'
      h.orders = undefined
      add(
        s,
        h.teams.find((u) => u.id === h.primary)!,
        'conference',
        '重新协商',
        live.filter((x) => x.hallStep?.kind === 'bid').map((x) => x.id),
        c.reason
      )
      msg = c.reason
      break
    case 'retry':
      requireState(t?.status === 'failed')
      t.status = 'waiting'
      t.attempt = (t.attempt ?? 1) + 1
      t.messageId = undefined
      t.result = undefined
      msg = `重试 #${t.id}`
      break
    case 'pass':
      requireState(t?.status === 'verify')
      t.status = 'done'
      msg = `通过 #${t.id}`
      break
    case 'redo':
      requireState(
        t?.hallStep?.kind === 'job' && (t.status === 'verify' || h.phase === 'delivered')
      )
      replace(s, t, c.reason)
      h.phase = 'working'
      msg = `退回 #${t.id} ${c.reason}`
      break
    case 'pause':
    case 'resume':
      h.paused = c.op === 'pause'
      for (const x of live) {
        x.paused = h.paused
      }
      msg = h.paused ? '暂停新派发' : '继续派发'
      break
    case 'cancel':
      for (const x of live) {
        if (['waiting', 'verify', 'draft'].includes(x.status)) {
          x.status = 'cancelled'
        }
      }
      h.phase = 'cancelled'
      msg = '取消后续调度'
      break
    case 'accept':
      requireState(h.phase === 'delivered')
      h.phase = 'closed'
      h.closed = Date.now()
      msg = '验收通过'
  }
  requireState(s.tasks.length <= 64)
  event(s, '我', msg, t?.id)
  return s
}
