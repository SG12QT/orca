import type { Office, Order } from './leader-schema'
import type { TeamTask, ProjectTeam } from './project-team'

type Item = Office['events'][number]
export type State = ProjectTeam & { office: Office; tasks: TeamTask[] }
export const unfinished = (t: TeamTask) =>
  !t.superseded && !['done', 'cancelled'].includes(t.status)
export function runTasks(team: ProjectTeam, run = team.office?.active) {
  return (team.tasks ?? []).filter(
    (t) => t.directive && run && t.workflowRunId === run && !t.superseded
  )
}
export function record(s: State, kind: Item['kind'], who: string, text: string, task?: TeamTask) {
  const run = task?.workflowRunId ?? s.office.active
  if (!run) {
    throw new Error('会话已结束')
  }
  s.office.events.push({ kind, who, run, text, task: task?.id, at: Date.now() })
}
export function note(s: State, text: string) {
  record(s, 'system', '调度', text)
}
export function seat(s: State, id: string) {
  const found = s.seats.find((b) => b.botId === id)
  if (!found || found.access === 'discussion') {
    throw new Error('岗位已失效，请检查团队配置')
  }
  return found
}
export function add(
  s: State,
  uuid: () => string,
  t: Pick<TeamTask, 'botId' | 'title' | 'detail' | 'status' | 'directive'> & Partial<TeamTask>
) {
  if (s.tasks.length >= 64) {
    throw new Error('当前讨论已达 64 个步骤，请新建讨论')
  }
  const task: TeamTask = {
    dependsOn: [],
    ...t,
    id: s.tasks.length + 1,
    workflowName: s.office.name,
    workflowRunId: s.office.active,
    auditId: uuid(),
    attempt: 1
  }
  s.tasks.push(task)
  return task
}
function planner(s: State) {
  return [
    '你是团队负责人。用中文直接和用户沟通。此次仅规划，不执行。结合专长、当前项目和成员权限评估适配、风险和分工。尊重用户要求的审查节点。不要把计划当作授权。讨论或需要追问时 steps 为空。',
    '仅返回一行 JSON，接着另起一行写 TEAM_DONE。reply 是对用户的自然语言回复，最多 500 字。steps 最多 10 项。member 为下方岗位编号，after 为前置步骤序号（从 1 开始），无依赖可并行。review 表示此产物需用户确认，topic 为讨论主题。无需增加最终汇总步骤。',
    '{"reply":"…","steps":[{"title":"…","member":2,"after":[],"detail":"…","review":false,"topic":"…"}]}',
    JSON.stringify({
      team: s.office.name,
      area: s.office.area,
      positions: s.seats.map((a, i) => [
        i + 1,
        a.role,
        a.access,
        a.botId === s.office.leader ? 'Leader' : ''
      ])
    })
  ].join('\n')
}
function message(s: State, a: Extract<Order, { op: 'say' }>, uuid: () => string) {
  const current = runTasks(s)
  if (
    current.some((t) => t.directive?.kind === 'brief' && unfinished(t) && t.status === 'running')
  ) {
    throw new Error('请等待负责人回复')
  }
  const planned = current.some((t) => t.status === 'draft')
  const revising = planned || !s.office.active
  if (planned) {
    for (const t of current) {
      if (t.status === 'draft') {
        t.status = 'cancelled'
      }
    }
    note(s, '撤回未执行的计划，按新要求重新评估')
  }
  if (revising) {
    s.office.active = uuid()
    s.office.paused = false
  } else {
    if (
      !current.some((t) => t.directive?.kind === 'step' && unfinished(t)) ||
      current.some((t) => ['note', 'brief'].includes(t.directive?.kind ?? '') && unfinished(t))
    ) {
      throw new Error('请等待负责人回复或先处理当前阻塞')
    }
    s.office.paused = true
    for (const t of current) {
      if (t.status === 'waiting') {
        t.paused = true
      }
    }
    note(s, '收到补充要求，暂停后续派工。已发出的工作不会自动停止。')
  }
  const threadId = current[0]?.threadId ?? a.threadId
  const task = add(s, uuid, {
    threadId,
    botId: s.office.leader,
    title: revising ? '需求评估' : '补充要求',
    status: 'waiting',
    detail: revising ? '评估需求并拟定团队计划' : '仅答复补充要求并说明影响。不得自行扩大授权。',
    directive: {
      kind: revising ? 'brief' : 'note',
      version: 1,
      topic: '负责人对话',
      ownerText: a.text
    }
  })
  record(s, 'owner', '我', a.text, task)
}
export function leadPrompt(team: ProjectTeam, task: TeamTask) {
  if (!task.directive || !team.office) {
    return ''
  }
  const state = team as State
  const { kind, ownerText } = task.directive
  const updates = runTasks(team, task.workflowRunId)
    .filter((t) => t.directive?.kind === 'note' && t.status === 'done')
    .map((t) => t.directive?.ownerText)
  return [
    kind === 'brief' ? planner(state) : '',
    ownerText ? `用户消息：${ownerText}` : '',
    kind === 'step' || kind === 'report'
      ? `已确认需求：${JSON.stringify(runTasks(team, task.workflowRunId)[0]?.directive?.ownerText)}`
      : '',
    updates.length ? `补充说明（不得扩大已批准的范围）：${JSON.stringify(updates)}` : '',
    kind === 'note'
      ? `当前进度：${JSON.stringify(runTasks(team).map((t) => [t.title, t.status]))}`
      : ''
  ]
    .filter(Boolean)
    .join('\n')
}
function approve(s: State, a: Extract<Order, { op: 'review' }>, uuid: () => string) {
  const tasks = runTasks(s),
    t = tasks.find((x) => x.id === a.task)
  if (
    !t?.directive ||
    t.directive.version !== a.version ||
    !['verify', 'failed', 'cancelled'].includes(t.status)
  ) {
    throw new Error('产物版本已变化，请刷新')
  }
  if (a.decision === 'approve') {
    if (t.status !== 'verify') {
      throw new Error('失败的任务不能通过审查')
    }
    t.status = 'done'
    record(s, 'review', '我', `通过 V${a.version} ${a.reason}`, t)
    if (t.directive.kind === 'report') {
      s.office.active = undefined
      s.office.paused = false
    }
    return
  }
  if (!a.reason) {
    throw new Error('请填写修改意见')
  }
  if (t.directive.kind === 'brief' || t.directive.kind === 'note') {
    throw new Error('请结束当前计划后重新发送需求')
  }
  record(s, 'review', '我', `退回 V${a.version} · ${a.reason}`, t)
  const replacement = add(s, uuid, {
    botId: t.botId,
    title: t.title,
    threadId: t.threadId,
    detail: t.detail,
    dependsOn: t.dependsOn,
    replaces: t.id,
    feedback: a.reason,
    status: 'waiting',
    paused: s.office.paused,
    checkpoint: true,
    directive: { ...t.directive, version: a.version + 1 }
  })
  t.superseded = true
  for (const after of tasks) {
    after.dependsOn = after.dependsOn.map((n) => (n === t.id ? replacement.id : n))
  }
  record(s, 'route', '负责人', `安排修订 V${a.version + 1}`, replacement)
}
export function commandTeam(team: ProjectTeam, a: Order, uuid: () => string): ProjectTeam {
  if (a.op === 'bind') {
    if (
      team.office?.active ||
      team.tasks?.some((t) => !t.superseded && ['waiting', 'running', 'verify'].includes(t.status))
    ) {
      throw new Error('请先结束当前队列或审批')
    }
    const { unit } = a
    return {
      ...team,
      mode: 'execution',
      parallelism: a.parallelism,
      curatorBotId: undefined,
      autoReview: false,
      seats: unit.positions.map((p) => ({
        ...p,
        access: p.botId !== unit.leader && a.workers.includes(p.botId) ? 'work' : 'review',
        approval: 'ask'
      })),
      office: {
        name: unit.name,
        area: unit.area,
        leader: unit.leader,
        policy: a.policy,
        events: team.office?.events ?? []
      }
    }
  }
  if (team.mode !== 'execution' || !team.office) {
    throw new Error('请先绑定研发组')
  }
  const s = structuredClone({ ...team, office: team.office, tasks: team.tasks ?? [] })
  const o = s.office
  seat(s, o.leader)
  if (a.op === 'say') {
    if (
      !o.active &&
      s.tasks.some((t) => ['running', 'waiting', 'verify'].includes(t.status) && !t.superseded)
    ) {
      throw new Error('请先结束已有看板任务')
    }
    message(s, a, uuid)
    return s
  }
  if (!o.active) {
    throw new Error('当前没有进行中的计划')
  }
  const tasks = runTasks(s)
  if (a.op === 'review') {
    approve(s, a, uuid)
    return s
  }
  if (a.op === 'gate') {
    const t = tasks.find((t) => t.id === a.task)
    if (
      !t ||
      t.directive?.kind !== 'step' ||
      !['draft', 'waiting', 'running'].includes(t.status) ||
      t.replaces
    ) {
      throw new Error('当前节点已不可修改')
    }
    t.checkpoint = a.enabled
    record(s, 'review', '我', a.enabled ? '设置人工审查' : '取消人工审查', t)
    return s
  }
  if (a.command === 'cancel') {
    if (tasks.some((t) => t.status === 'running')) {
      throw new Error('仍有运行中的成员，请先暂停并等待结束，或在看板停止成员')
    }
    for (const t of tasks) {
      if (unfinished(t)) {
        t.status = 'cancelled'
      }
    }
    note(s, '已取消余下工作')
    o.active = undefined
    o.paused = false
  } else if (a.command === 'start') {
    const drafts = tasks.filter((t) => t.status === 'draft')
    if (o.paused || !drafts.length) {
      throw new Error('没有待授权的计划')
    }
    record(s, 'review', '我', '确认计划，允许按当前分工执行')
    for (const t of drafts) {
      seat(s, t.botId)
      t.status = 'waiting'
      record(s, 'route', '负责人', `分派给 ${seat(s, t.botId).role}`, t)
    }
  } else {
    const pause = a.command === 'pause'
    if (!pause && tasks.some((t) => t.directive?.kind === 'note' && unfinished(t))) {
      throw new Error('请等待负责人确认补充要求')
    }
    o.paused = pause
    for (const t of tasks) {
      if (t.status === 'waiting' && t.directive?.kind !== 'note') {
        t.paused = pause
      }
    }
    note(s, pause ? '暂停新派工，已启动的成员继续完成当前工作' : '已恢复派工')
  }
  return s
}
