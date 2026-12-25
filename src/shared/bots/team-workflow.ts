import type { ProjectTeam, TeamTask, TeamAction } from './project-team'
import { seatFor } from './project-team'

export type Definition = NonNullable<ProjectTeam['workflows']>[number]
export type FlowAction = Extract<
  TeamAction,
  { kind: 'saveFlow' | 'planFlow' | 'controlFlow' | 'rework' | 'removeFlow' }
>
export function isFlowAction(action: TeamAction): action is FlowAction {
  return ['saveFlow', 'planFlow', 'controlFlow', 'rework', 'removeFlow'].includes(action.kind)
}
export function validateSteps(steps: Definition['steps']) {
  const seen = new Set<number>()
  for (const [index, s] of steps.entries()) {
    if (
      !s.title.trim() ||
      !s.botId ||
      s.dependsOn.some((d) => !seen.has(d)) ||
      new Set(s.dependsOn).size !== s.dependsOn.length
    ) {
      throw new Error('请选择执行人并且只依赖前面的步骤，不能重复依赖')
    }
    seen.add(index + 1)
  }
}
export function currentSteps(tasks: TeamTask[]) {
  const replaced = new Set(tasks.map((t) => t.replaces))
  return tasks.filter((t) => !replaced.has(t.id))
}
export function applyFlow(
  team: ProjectTeam,
  action: FlowAction,
  uuid: () => string,
  members: string[]
): ProjectTeam {
  const list = team.workflows ?? [],
    tasks = team.tasks ?? []
  function check(botId: string, execute = false) {
    if (!members.includes(botId)) {
      throw new Error('请更换已离开团队的成员')
    }
    if (execute && (team.mode !== 'execution' || seatFor(team, botId).access === 'discussion')) {
      throw new Error('请先在成员分工启用执行模式，并授予执行人审查或执行权限')
    }
  }
  if (action.kind === 'saveFlow') {
    const { name, steps } = action
    validateSteps(steps)
    for (const s of steps) {
      check(s.botId)
    }
    const base = list.find((w) => w.id === action.id)
    if (action.id && (!base || base.version !== action.version)) {
      throw new Error('模板已变化，请重新选择后编辑')
    }
    if (list.some((w) => w.name === name && w !== base)) {
      throw new Error('模板名称重复')
    }
    if (!base && list.length >= 12) {
      throw new Error('每个团队最多保存 12 个模板')
    }
    const next = { id: base?.id ?? uuid(), version: (base?.version ?? 0) + 1, name, steps }
    return { ...team, workflows: [next, ...list.filter((w) => w !== base)] }
  }
  if (action.kind === 'removeFlow') {
    const w = list.find((w) => w.id === action.id && w.version === action.version)
    if (!w) {
      throw new Error('模板已变化')
    }
    return { ...team, workflows: list.filter((item) => item !== w) }
  }
  if (action.kind === 'planFlow') {
    const w = list.find((w) => w.id === action.id && w.version === action.version)
    if (!w) {
      throw new Error('模板已变化，请重新选择')
    }
    validateSteps(w.steps)
    if (tasks.length + w.steps.length > 64) {
      throw new Error('看板最多容纳 64 项，请先清理已结束任务')
    }
    const run = uuid()
    const planned = w.steps.map((s, i): TeamTask => {
      check(s.botId)
      return {
        ...s,
        id: tasks.length + i + 1,
        status: 'draft',
        dependsOn: s.dependsOn.map((n) => tasks.length + n),
        workflowRunId: run,
        workflowName: w.name,
        workflowVersion: w.version,
        round: 1,
        threadId: action.threadId
      }
    })
    return { ...team, tasks: [...tasks, ...planned] }
  }
  const run = currentSteps(tasks.filter((t) => t.workflowRunId === action.run))
  if (!run.length) {
    throw new Error('找不到此工作流的任务')
  }
  if (action.kind === 'controlFlow') {
    const control = action.control
    let changed = false
    const next = tasks.map((t): TeamTask => {
      if (!run.includes(t)) {
        return t
      }
      if (control === 'start' && t.status === 'draft') {
        check(t.botId, true)
        if (t.dependsOn.some((d) => run.find((p) => p.id === d)?.status === 'cancelled')) {
          throw new Error('请先返工已取消的前置步骤')
        }
        changed = true
        return { ...t, status: 'waiting', paused: undefined }
      }
      if (control === 'stop' && ['draft', 'waiting', 'verify', 'failed'].includes(t.status)) {
        changed = true
        return { ...t, status: 'cancelled', paused: undefined }
      }
      if (
        t.status === 'waiting' &&
        ((control === 'pause' && !t.paused) || (control === 'resume' && t.paused))
      ) {
        if (control === 'resume') {
          check(t.botId, true)
        }
        changed = true
        return { ...t, paused: control === 'pause' ? true : undefined }
      }
      return t
    })
    if (!changed) {
      throw new Error('没有可操作的步骤，请刷新后重试')
    }
    return { ...team, tasks: next }
  }
  const root = run.find((t) => t.id === action.task)
  if (!root || !['verify', 'done', 'failed', 'cancelled'].includes(root.status)) {
    throw new Error('请选择已经结束或待验收的步骤')
  }
  // Every edge points to an earlier task. Clone only the affected suffix of the graph.
  const ids = new Map<number, number>()
  const round = Math.max(...run.map((t) => t.round ?? 1)) + 1
  const fresh: TeamTask[] = []
  for (const t of run) {
    if (t !== root && !t.dependsOn.some((id) => ids.has(id))) {
      continue
    }
    if (t.status === 'running') {
      throw new Error('受影响的步骤还在运行，请等待结束后返工')
    }
    check(t.botId)
    const id = tasks.length + fresh.length + 1
    ids.set(t.id, id)
    fresh.push({
      ...t,
      id,
      auditId: undefined,
      status: 'draft',
      round,
      replaces: t.id,
      dependsOn: t.dependsOn.map((d) => ids.get(d) ?? d),
      feedback: t === root ? action.reason : undefined,
      paused: undefined,
      attempt: undefined,
      messageId: undefined,
      result: undefined
    })
  }
  if (tasks.length + fresh.length > 64) {
    throw new Error('返工后将超出 64 个任务的上限')
  }
  return {
    ...team,
    tasks: [
      ...tasks.map((t): TeamTask =>
        ids.has(t.id)
          ? {
              ...t,
              superseded: true,
              paused: undefined,
              status: t.status === 'waiting' || t.status === 'draft' ? 'cancelled' : t.status
            }
          : t
      ),
      ...fresh
    ]
  }
}
