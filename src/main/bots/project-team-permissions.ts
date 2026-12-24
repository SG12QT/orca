import type { BotGroup, BotGroupMessage, BotGroupTurn } from '../../shared/bots/bot-group'
import { taskSeat, teamApprovals } from '../../shared/bots/project-team'
import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-host'
import { setChatMode } from './bot-home-permission-sync'
import type { BotGroupRuntime } from './bot-group-runtime'
import { requireGroupBots } from './bot-group-membership'

export async function applyTeamApproval(
  groups: BotGroupRuntime,
  host: StructuredAgentSessionHost,
  room: BotGroup,
  message: BotGroupMessage,
  turn: BotGroupTurn
) {
  if (
    !message.teamTaskId &&
    room.team?.tasks?.some(
      (t) => t.status === 'running' && t.botId === turn.botId && t.threadId === message.threadId
    )
  ) {
    throw new Error('任务执行期间不接受其他交接')
  }
  const bot = requireGroupBots(groups, [turn.botId], room.teamWorkspace?.id)[0]
  const record = host.deps.store.requireWritableRecord(turn.sessionId)
  const seat = taskSeat(room.team, turn.botId, message.teamTaskId)
  const task = room.team?.tasks?.find(
    (t) => t.id === message.teamTaskId && t.messageId === message.id && t.status === 'running'
  )
  if (
    message.teamTaskId &&
    (!task ||
      task.botId !== bot.id ||
      seat.access === 'discussion' ||
      room.team?.mode !== 'execution')
  ) {
    throw new Error('任务授权已失效')
  }
  const approval = task && !task.digestFor && seat.access === 'work' ? seat.approval : 'ask'
  if (
    task &&
    (!teamApprovals(record.provider).includes(approval) || record.provider !== bot.agent)
  ) {
    throw new Error('执行人或审批策略已改变')
  }
  if (
    record.permissionMode !== approval &&
    !(await setChatMode(host, bot, turn.sessionId, record, approval))
  ) {
    throw new Error('无法应用该成员的审批方式，已停止发送')
  }
}
