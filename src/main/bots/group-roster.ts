import { canJoinTeam } from '../../shared/bots/team-scope'
import { BotFailureError } from '../../shared/bots/bot-failure-copy'
import type { Bot } from '../../shared/bot-types'
import type { BotGroupRuntime } from './bot-group-runtime'
/** The bots behind these ids, refusing duplicates and bots this host cannot run in a room. */
export function requireGroupBots(
  groups: BotGroupRuntime,
  ids: readonly string[],
  workspaceId?: string
): Bot[] {
  groups.runtime.bots.assertEnabled()
  if (new Set(ids).size !== ids.length) {
    throw new BotFailureError('groupBotTwice')
  }
  return ids.map((id) => {
    const bot = groups.runtime.bots.list().find((bot) => bot.id === id)
    if (!bot) {
      throw new BotFailureError('groupBotGone')
    }
    if (!canJoinTeam(bot, workspaceId)) {
      throw new Error('此 Bot 仅可加入所属项目的聊天室')
    }
    if (bot.hostId !== 'local') {
      throw new BotFailureError('groupLocalOnly')
    }
    return bot
  })
}
