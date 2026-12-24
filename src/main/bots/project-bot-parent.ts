import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { botStartOptions } from './bot-start-options'
import type { Bot } from '../../shared/bot-types'

// A child only follows the provider's launch defaults. Home, grants and history stay private.
export function projectBotLaunch(bot: Bot, list: () => readonly Bot[]): Bot {
  if (!bot.teamRepoId || !bot.teamParentId || bot.launch) {
    return bot
  }
  const parent = list().find(
    (item) =>
      item.id === bot.teamParentId &&
      !item.teamRepoId &&
      !item.projectId &&
      item.hostId === bot.hostId &&
      item.agent === bot.agent
  )
  return parent?.launch ? { ...bot, launch: parent.launch } : bot
}

export function projectStartOptions(runtime: OrcaRuntimeService, bot: Bot, background: boolean) {
  const effective = projectBotLaunch(bot, () => runtime.bots.list())
  return botStartOptions(() => runtime.requireStore().getSettings(), effective, background)
}
