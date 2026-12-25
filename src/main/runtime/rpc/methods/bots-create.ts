// `bots.create`: the owner's New bot, in Orca (desktop or phone). A bot only proposes one
// (`bots.createOffer`); creating from its card records the new bot against that card.
import { BotCreate } from '../../../../shared/rpc-contract/bots-params'
import { botFirstKickoff } from '../../../../shared/bots/bot-import'
import { botMadeForWorkspacesKickoff } from '../../../../shared/bots/bot-made-for-workspaces'
import { getRepoIdFromWorktreeId } from '../../../../shared/worktree/id'
import { resolveTeamMember } from '../../../bots/resolve-team-member'
import { projectBotLaunch } from '../../../bots/project-bot-parent'
import { runtimeBotChats } from '../../../bots/bot-chat-session'
import { ownerOnly } from './bots-caller-gates'
import { createBotFromShare } from '../../../bots/sharing/bot-share-create'
import { botTemplateCreation, createBotFromTemplate } from '../../../bots/bot-template-create'
import { botShareCreateDeps } from './bots-share-create-deps'
import { defineMethod, InvalidArgumentError } from '../core'

export const BOT_CREATE_METHOD = defineMethod({
  name: 'bots.create',
  permission: 'workspace',
  share: 'not-shared',
  params: BotCreate,
  handler: async (
    {
      handOff,
      takingOver,
      forGroup,
      fromOffer,
      fromShare,
      fromTemplate,
      reuseTeamMember,
      ...params
    },
    context
  ) => {
    const { runtime } = context
    runtime.bots.assertEnabled()
    // A bot proposes new bots (`bot create --offer`); only its owner creates one, in Orca.
    ownerOnly(
      context,
      'A bot can’t create a bot. Propose one with `orca bot create --offer`; your owner creates it from the card.'
    )
    if (params.reuseFromRepoId && !params.teamParentId) {
      throw new InvalidArgumentError('请选择要复用的项目 Bot')
    }
    if (params.teamParentId) {
      const parent = runtime.bots.list().find((bot) => bot.id === params.teamParentId)
      if (
        !params.teamWorkspaceId ||
        !parent ||
        parent.teamRepoId !== params.reuseFromRepoId ||
        parent.teamRepoId === getRepoIdFromWorktreeId(params.teamWorkspaceId) ||
        parent.projectId ||
        parent.shareViewer ||
        parent.hostId !== 'local' ||
        parent.agent !== params.agent ||
        params.permissionMode ||
        !['codex', 'antigravity', 'opencode'].includes(parent.agent)
      ) {
        throw new InvalidArgumentError('请核对来源项目、主机和 Bot 类型')
      }
      if (parent.teamRepoId && !params.launch) {
        // Freeze only the effective model. A copy never follows another project's settings.
        const model = projectBotLaunch(parent, () => runtime.bots.list()).launch?.model
        if (model) {
          params.launch = { model }
        }
      }
      params.avatar = parent.avatar
      params.avatarColor = parent.avatarColor ?? undefined
      params.avatarOutfit = parent.avatarOutfit ?? undefined
    }
    if (params.teamWorkspaceId) {
      if (
        !forGroup ||
        takingOver ||
        handOff ||
        fromOffer ||
        fromShare ||
        fromTemplate ||
        params.projectId ||
        params.importFrom
      ) {
        throw new InvalidArgumentError('项目 Bot 请从项目聊天室创建')
      }
      const { resolveBotWorkspace } = await import('../../../bots/bot-group-workspace')
      await resolveBotWorkspace(runtime, params.teamWorkspaceId)
    }
    if (reuseTeamMember) {
      if (!params.teamWorkspaceId || !params.teamParentId || params.reuseFromRepoId !== undefined) {
        throw new InvalidArgumentError('项目成员必须从全局 Bot 衍生')
      }
      const repo = getRepoIdFromWorktreeId(params.teamWorkspaceId)
      const member = await resolveTeamMember(
        runtime,
        repo,
        params.teamParentId,
        () => runtime.bots.list(),
        () => runtime.bots.create(params)
      )
      return { bot: member }
    }
    let bot
    if (fromShare) {
      bot = await createBotFromShare(botShareCreateDeps(runtime), { ...params, fromShare })
    } else if (fromOffer) {
      if (!runtime.bots.list().some((entry) => entry.id === fromOffer.botId)) {
        throw new InvalidArgumentError('The bot that proposed this bot is gone.')
      }
      // A template offer is still made once per card, its package installed in that same step.
      const template = fromTemplate
        ? botTemplateCreation(botShareCreateDeps(runtime), { ...params, fromTemplate })
        : null
      const made = await runtime.bots.createFromOffer(
        { ...(template?.params ?? params), fromOffer },
        template?.origin,
        template?.finish
      )
      if (made.existing) {
        // Already created from this card (another window, or Create and Edit at once): that bot,
        // with no second first turn.
        if (!made.bot) {
          throw new InvalidArgumentError('A bot was already created from that card, then deleted.')
        }
        return { bot: made.bot }
      }
      bot = made.bot!
    } else if (fromTemplate) {
      bot = await createBotFromTemplate(botShareCreateDeps(runtime), { ...params, fromTemplate })
    } else {
      bot = await runtime.bots.create(params)
    }
    if (bot.projectId) {
      runtime.notifyMcpServersChanged?.()
    }
    // Made in Hand to bot: its first turn is the hand-over, once the workspace is under its home.
    if (takingOver || forGroup) {
      return { bot }
    }
    // The bot speaks first: its first-run rules turn this into a greeting. Made for workspaces, it then
    // offers to take them over; made from another app's bot, its first turn brings that bot over; made
    // from a link, it says whose; made from a template, it says which.
    const first = runtimeBotChats(runtime).sendToChat(
      bot.id,
      'owner',
      handOff ? botMadeForWorkspacesKickoff(handOff) : botFirstKickoff(bot),
      'bot-created'
    )
    first.catch((error: unknown) => console.warn('[bots] first-run kickoff failed:', error))
    return { bot }
  }
})
