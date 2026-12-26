import type { BotGroup } from '../../shared/bots/bot-group'
import { transitionHall } from '../../shared/bots/hall-engine'
import { reportText } from '../../shared/bots/hall-responses'
import { event, requireState } from '../../shared/bots/hall-state'
import { taskVerdict } from '../../shared/bots/project-team-tasks'
import type { BotGroupRuntime } from './bot-group-runtime'
import { isGroupTurnStopped } from './bot-group-stopped-turn'
function stored(groups: BotGroupRuntime, group: BotGroup, id: number, messageId?: string) {
  const team = group.team
  const task = team?.tasks?.find((t) => t.id === id)
  requireState(
    team?.hall && task?.hallStep && task.workflowRunId === team.hall.id,
    '找不到本轮任务'
  )
  const key = messageId ?? task.messageId
  requireState(
    key &&
      (key === task.messageId ||
        team.hall.events.some((e) => e.task === id && e.messageId === key)),
    '消息不属于此任务'
  )
  const post = groups.store.message(key)
  requireState(
    post &&
      post.groupId === group.id &&
      post.teamTaskId === id &&
      post.threadId === task.threadId &&
      post.turns.length === 1 &&
      post.turns[0].botId === task.botId,
    '找不到匹配的原始消息'
  )
  const turn = post.turns[0]
  requireState(!turn.revoked && turn.reply, '该回复已撤回或没有正文')
  return { team, task, post, turn, raw: turn.reply }
}
export function readHallReply(
  groups: BotGroupRuntime,
  groupId: string,
  ref: { task: number; messageId: string }
) {
  const { task, raw } = stored(groups, groups.store.get(groupId), ref.task, ref.messageId)
  try {
    return { text: reportText(task, raw) }
  } catch {
    return { text: raw }
  }
}
export function recoverBid(groups: BotGroupRuntime, group: BotGroup, id: number) {
  const { team, task, post, turn, raw } = stored(groups, group, id)
  requireState(
    team.hall?.phase === 'bidding' &&
      !task.superseded &&
      task.status === 'failed' &&
      task.hallStep?.kind === 'bid',
    '仅可恢复正在评估的失败回复'
  )
  const verdict = taskVerdict(turn, isGroupTurnStopped(groups, post, turn))
  requireState(
    verdict === 'done' ||
      (verdict === 'verify' && turn.outcome === 'success' && !raw.includes('TEAM_BLOCKED')),
    '原回复未成功完成，请检查后重试'
  )
  const result = transitionHall(
    team,
    { ...task, status: 'done', hallStep: { ...task.hallStep, omitted: false } },
    raw,
    false
  )
  const restored = result.tasks[id - 1]
  requireState(restored?.status === 'done', restored?.result || '原回复无法恢复')
  event(result, '调度', `已从保存的消息恢复 #${id}，未重复请求评估。`, id)
  return result
}
