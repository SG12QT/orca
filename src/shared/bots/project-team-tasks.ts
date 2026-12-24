import type { BotGroupTurn } from './bot-group-schema'
import { seatFor, type ProjectTeam, type TeamAction, type TeamTask } from './project-team'

export function readyTask(tasks: readonly TeamTask[]) {
  if (tasks.some((t) => t.status === 'running')) {
    return undefined
  }
  return tasks.find(
    (t) =>
      t.status === 'waiting' &&
      t.dependsOn.every((id) => tasks.some((p) => p.id === id && p.status === 'done'))
  )
}

export function taskVerdict(
  turn: Pick<BotGroupTurn, 'revoked' | 'error' | 'reply' | 'outcome'>,
  stopped: boolean
): TeamTask['status'] {
  if (stopped || turn.revoked || turn.outcome === 'cancellation') {
    return 'cancelled'
  }
  if (turn.error || (turn.outcome && turn.outcome !== 'success')) {
    return 'failed'
  }
  if (turn.reply === undefined) {
    return 'running'
  }
  if (!turn.reply || /(?:^|\n)TEAM_BLOCKED\s*$/u.test(turn.reply)) {
    return 'failed'
  }
  return turn.outcome === 'success' && /(?:^|\n)TEAM_DONE\s*$/u.test(turn.reply) ? 'done' : 'verify'
}

export function changeTasks(
  team: ProjectTeam,
  action: Exclude<TeamAction, { kind: 'configure' }>
): TeamTask[] {
  const tasks = team.tasks ?? []
  if (action.kind === 'clear') {
    if (tasks.some((t) => !['done', 'cancelled'].includes(t.status))) {
      throw new Error('请先完成或取消剩余任务')
    }
    return []
  }
  if (team.mode !== 'execution') {
    throw new Error('请先切换到执行模式')
  }
  const allowed = (botId: string) => {
    if (seatFor(team, botId).access === 'discussion') {
      throw new Error('请先为执行人设置任务权限')
    }
  }
  if (action.kind === 'create') {
    allowed(action.draft.botId)
    if (tasks.length >= 64) {
      throw new Error('看板已满，请先清理已结束的任务')
    }
    const deps = new Set(action.draft.dependsOn)
    if (
      deps.size !== action.draft.dependsOn.length ||
      [...deps].some((id) => !tasks.some((t) => t.id === id && t.status !== 'cancelled'))
    ) {
      throw new Error('只能依赖看板中已有且未取消的任务')
    }
    return [...tasks, { ...action.draft, id: tasks.length + 1, status: 'draft' }]
  }
  if (action.kind === 'start' && action.id === undefined) {
    if (!tasks.some((t) => t.status === 'draft')) {
      throw new Error('没有待启动的任务')
    }
    return tasks.map((t) => {
      if (t.status !== 'draft') {
        return t
      }
      allowed(t.botId)
      return { ...t, status: 'waiting' }
    })
  }
  const current = tasks.find((t) => t.id === action.id)
  if (!current) {
    throw new Error('任务不存在')
  }
  function replace(status: TeamTask['status']): TeamTask[] {
    return tasks.map((t) =>
      t === current
        ? {
            ...t,
            status,
            ...(status === 'waiting' ? { messageId: undefined, result: undefined } : {})
          }
        : t
    )
  }
  if (action.kind === 'accept' && current.status === 'verify') {
    return replace('done')
  }
  if (action.kind === 'start' && ['draft', 'failed', 'verify'].includes(current.status)) {
    allowed(current.botId)
    return replace('waiting')
  }
  if (action.kind === 'cancel' && !['running', 'done', 'cancelled'].includes(current.status)) {
    return replace('cancelled')
  }
  throw new Error('任务状态已变化，请刷新看板')
}
