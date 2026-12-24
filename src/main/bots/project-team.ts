import type { Bot } from '../../shared/bot-types'
import type { BotGroup } from '../../shared/bots/bot-group'
import { checkConfig, type TeamAction } from '../../shared/bots/project-team'
import type { BotGroupRuntime } from './bot-group-runtime'

export function updateProjectTeam(
  groups: BotGroupRuntime,
  group: BotGroup,
  bots: Bot[],
  action: TeamAction
): BotGroup {
  if (!group.teamWorkspace) {
    throw new Error('仅项目聊天室支持团队配置')
  }
  checkConfig(action.config, bots)
  const next = { ...group, revision: group.revision + 1, team: { ...group.team, ...action.config } }
  groups.store.put(next)
  groups.changed()
  return next
}
