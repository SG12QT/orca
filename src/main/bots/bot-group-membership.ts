import { beginPm, checkDispatch } from './pm-notebook'
import { requireGroupBots } from './group-roster'
export { requireGroupBots } from './group-roster'
import { beginHall } from './project-hall'
import { bindUnit } from './organization-unit'
import { startMembers, closeSessions, withFormerSessions } from './bot-group-seat-sessions'
import { BotFailureError } from '../../shared/bots/bot-failure-copy'
import { randomUUID } from 'node:crypto'
import type { z } from 'zod'
import {
  botGroupRoomMembers,
  type BotGroup,
  type BotGroupCreate,
  type BotGroupMember,
  type BotGroupUpdate
} from '../../shared/bots/bot-group'
import { frozenBotGroupTurnItems } from './bot-group-frozen-turn-items'
import { botChatReads } from './bot-chat-reads'
import type { BotGroupTurnStretch } from '../../shared/bots/bot-group-turn-takeovers'
import { groupTakesOver } from './bot-group-follow-up-delivery'
import { runKeyedSerializedOperation } from '../../shared/concurrency/keyed-serialized-operations'
import { scheduleTeam } from './project-team-scheduler'
import { updateProjectTeam } from './project-team'
import type { BotGroupRuntime } from './bot-group-runtime'
import * as remote from './bot-group-remote'
import { publishMembershipRevocation } from './bot-group-membership-revocation'
import { resolveTeamWorkspace } from './bot-group-workspace'
import { removeBotGroupHome } from './bot-home-workspace'

export async function createBotGroup(
  groups: BotGroupRuntime,
  input: z.infer<typeof BotGroupCreate>
): Promise<BotGroup> {
  const bots = requireGroupBots(groups, input.botIds, input.teamWorkspaceId)
  if (input.pmRequest && (input.hallRequest || input.unitRef || input.remoteBots?.length)) {
    throw new Error('PM 仅使用项目主机成员')
  }
  if (
    !input.pmRequest &&
    input.teamWorkspaceId &&
    bots.length + (input.remoteBots?.length ?? 0) < 2
  ) {
    throw new Error('Select at least two bots, including one on the workspace host.')
  }
  const teamWorkspace = input.teamWorkspaceId
    ? await resolveTeamWorkspace(groups, input.teamWorkspaceId)
    : undefined
  const remoteMembers = await remote.resolveNewGroupRemoteMembers(groups, bots, input)
  const id = randomUUID()
  if (input.hallRequest && (input.unitRef || input.remoteBots?.length)) {
    throw new Error('联合需求使用同一项目主机的组织名录')
  }
  const team = input.pmRequest
    ? await beginPm(groups, bots, input.teamWorkspaceId, input.pmRequest)
    : input.hallRequest
      ? await beginHall(groups, input.hallRequest, bots, input.teamWorkspaceId)
      : await bindUnit(input.unitRef, bots, input.teamWorkspaceId)
  const members = await startMembers(groups, bots, teamWorkspace)
  let home: Awaited<ReturnType<typeof groups.runtime.bots.createGroupHome>> | null = null
  try {
    home = await groups.runtime.bots.createGroupHome(input.name, bots[0].agent)
    const group: BotGroup = {
      id,
      name: input.name,
      hostId: 'local',
      revision: 1,
      ...home,
      members,
      ...(remoteMembers.length > 0 ? { remoteMembers } : {}),
      ...(teamWorkspace ? { teamWorkspace, team } : {}),
      replyMode: teamWorkspace ? { kind: 'all' } : { kind: 'bot', botId: bots[0].id },
      createdAt: Date.now()
    }
    if (team?.pm && teamWorkspace) {
      checkDispatch(groups, teamWorkspace.id, team.pm.plan.id, team.pm.writes)
    }
    groups.store.put(group)
    if (team?.hall || team?.pm) {
      scheduleTeam(groups, id)
    }
    groups.trackHomeFolderId?.(group.folderWorkspaceId)
    groups.changed()
    return group
  } catch (error) {
    await closeSessions(groups, members)
    if (home) {
      await removeBotGroupHome(groups.runtime, home).catch(() => undefined)
    }
    throw error
  }
}

export async function updateBotGroup(
  groups: BotGroupRuntime,
  input: z.infer<typeof BotGroupUpdate>
): Promise<BotGroup> {
  const computers = await remote.checkRemoteComputers(groups, input)
  return runKeyedSerializedOperation(groups.queues, input.groupId, async () => {
    const previous = groups.store.get(input.groupId)
    if (previous.revision !== input.revision) {
      throw new BotFailureError('groupChanged')
    }
    if (input.teamAction) {
      if (input.name || input.botIds || input.remoteBots || input.replyMode) {
        throw new Error('请单独更新 Agent Team')
      }
      const ids = previous.members.map((m) => m.botId)
      const members = requireGroupBots(groups, ids, previous.teamWorkspace?.id)
      return updateProjectTeam(groups, previous, members, input.teamAction)
    }
    if (
      previous.teamWorkspace &&
      (input.botIds || input.remoteBots) &&
      (previous.team?.pm ||
        previous.team?.hall ||
        previous.team?.office?.active ||
        previous.team?.tasks?.some((t) => t.status === 'running' || t.status === 'waiting'))
    ) {
      throw new Error('请先结束队列中的任务再调整成员')
    }
    const botIds = input.botIds ?? previous.members.map(({ botId }) => botId)
    const bots = requireGroupBots(groups, botIds, previous.teamWorkspace?.id)
    const remoteMembers = remote.resolveRemoteMembers(groups, bots, input, previous, computers)
    if (!previous.team?.pm && previous.teamWorkspace && bots.length + remoteMembers.length < 2) {
      throw new Error('项目团队至少保留两人')
    }
    const joiningBots = bots.filter(
      (bot) => !previous.members.some((member) => member.botId === bot.id)
    )
    // A bot that joins gets a session in every room, as each room's members do.
    const joining: BotGroupMember[][] = []
    try {
      if (joiningBots.length > 0) {
        if (previous.teamWorkspace) {
          await resolveTeamWorkspace(groups, previous.teamWorkspace.id, previous.teamWorkspace)
        }
        for (const _room of botGroupRoomMembers(previous)) {
          joining.push(await startMembers(groups, joiningBots, previous.teamWorkspace))
        }
      }
      const roster = (room: readonly BotGroupMember[], fresh: readonly BotGroupMember[]) =>
        bots.flatMap(
          (bot) =>
            room.find((member) => member.botId === bot.id) ??
            fresh.find((member) => member.botId === bot.id) ??
            []
        )
      const replyMode = input.replyMode ?? previous.replyMode
      if (
        replyMode.kind === 'bot' &&
        input.replyMode &&
        !bots.some((bot) => bot.id === replyMode.botId)
      ) {
        // A remote member answers when mentioned or in "all"; the default stays on this computer.
        throw new BotFailureError('groupReplierGone')
      }
      return await retireMembers(groups, {
        ...previous,
        name: input.name ?? previous.name,
        members: roster(previous.members, joining[0] ?? []),
        remoteMembers: remoteMembers.length > 0 ? remoteMembers : undefined,
        ...(previous.threads && {
          threads: previous.threads.map((thread, index) => ({
            ...thread,
            members: roster(thread.members, joining[index + 1] ?? [])
          }))
        }),
        replyMode
      })
    } catch (error) {
      await closeSessions(groups, joining.flat())
      throw error
    }
  })
}

/** A deleted bot leaves every room as a membership removal would. */
export async function removeBotFromGroups(groups: BotGroupRuntime, botId: string): Promise<void> {
  const staying = (member: BotGroupMember) => member.botId !== botId
  for (const { id } of groups.store.list({ strict: true })) {
    await runKeyedSerializedOperation(groups.queues, id, async () => {
      const previous = groups.store.get(id)
      if (!previous.members.every(staying)) {
        await retireMembers(groups, {
          ...previous,
          members: previous.members.filter(staying),
          ...(previous.threads && {
            threads: previous.threads.map((thread) => ({
              ...thread,
              members: thread.members.filter(staying)
            }))
          })
        })
      }
    })
  }
}

/** Another room in the group: every current member on a fresh session, as a new chat starts. */
export function createBotGroupThread(
  groups: BotGroupRuntime,
  groupId: string
): Promise<{ group: BotGroup; threadId: string }> {
  return runKeyedSerializedOperation(groups.queues, groupId, async () => {
    const previous = groups.store.get(groupId)
    if (previous.members.length === 0) {
      throw new BotFailureError('groupEmptyBeforeThread')
    }
    const bots = requireGroupBots(
      groups,
      previous.members.map((member) => member.botId),
      previous.teamWorkspace?.id
    )
    if (previous.teamWorkspace) {
      await resolveTeamWorkspace(groups, previous.teamWorkspace.id, previous.teamWorkspace)
    }
    const members = await startMembers(groups, bots, previous.teamWorkspace)
    const threadId = `bot-group-thread-${randomUUID()}`
    const group: BotGroup = {
      ...previous,
      threads: [...(previous.threads ?? []), { id: threadId, createdAt: Date.now(), members }]
    }
    try {
      groups.store.put(group)
    } catch (error) {
      await closeSessions(groups, members)
      throw error
    }
    groups.changed()
    return { group, threadId }
  })
}

/** Removes the room's rows first, so no queued turn is admitted while its sessions close. */
export function deleteBotGroup(groups: BotGroupRuntime, groupId: string): Promise<void> {
  return runKeyedSerializedOperation(groups.queues, groupId, async () => {
    const group = groups.store.get(groupId)
    groups.store.deleteGroup(groupId)
    groups.untrackHomeFolderId?.(group.folderWorkspaceId)
    publishMembershipRevocation(botGroupRoomMembers(group).flat())
    groups.changed()
    await closeSessions(groups, botGroupRoomMembers(group).flat())
    await removeBotGroupHome(groups.runtime, group)
  })
}

/** Saves `next` as the following revision; members it dropped keep their turns frozen as
 *  they stood, and their sessions close. A default that left falls back to mentions only. */
async function retireMembers(groups: BotGroupRuntime, next: BotGroup): Promise<BotGroup> {
  const previous = groups.store.get(next.id)
  const { replyMode } = next
  const group: BotGroup = {
    ...withFormerSessions(previous, next),
    revision: previous.revision + 1,
    replyMode:
      replyMode.kind === 'bot' && !next.members.some((member) => member.botId === replyMode.botId)
        ? { kind: 'mentions' }
        : replyMode
  }
  const kept = new Set(
    botGroupRoomMembers(group)
      .flat()
      .map((member) => member.sessionId)
  )
  const leaving = botGroupRoomMembers(previous)
    .flat()
    .filter((old) => !kept.has(old.sessionId))
  if (leaving.length === 0) {
    groups.store.put(group)
    groups.changed()
    return group
  }
  const leavingSessionIds = new Set(leaving.map((member) => member.sessionId))
  const reads = botChatReads(groups.runtime)
  const takesOver = groupTakesOver(groups, group.id)
  const frozen = new Map<string, BotGroupTurnStretch>()
  const leavingTurns = groups.store
    .messages(group.id, Number.MAX_SAFE_INTEGER)
    .flatMap((message) => message.turns.filter((turn) => leavingSessionIds.has(turn.sessionId)))
  for (const turn of leavingTurns) {
    // One turn per read, as the room reads it, so a long chat never has to fit one reply.
    const read = await reads.turnItems(turn.sessionId, [turn], undefined, takesOver)
    for (const [operationId, { items, ...continuation }] of read) {
      frozen.set(operationId, { ...continuation, items: frozenBotGroupTurnItems(items) })
    }
  }
  groups.store.transaction(() => {
    groups.store.put(group)
    for (const message of groups.store.messages(group.id, Number.MAX_SAFE_INTEGER)) {
      const retired = message.turns.filter((turn) => leavingSessionIds.has(turn.sessionId))
      if (retired.length === 0) {
        continue
      }
      // A retired turn is owed nothing more, so its pending send goes with it.
      groups.store.delivered(retired.map((turn) => turn.operationId))
      groups.store.update({
        ...message,
        turns: message.turns.map((turn) => {
          if (!leavingSessionIds.has(turn.sessionId)) {
            return turn
          }
          // A turn posted after the reads was never read, so it freezes empty.
          const { items, ...continuation } = frozen.get(turn.operationId) ?? { items: [] }
          return { ...turn, ...continuation, revoked: true, frozenItems: items }
        })
      })
    }
  })
  publishMembershipRevocation(leaving)
  await closeSessions(groups, leaving)
  if (group.team) {
    scheduleTeam(groups, group.id)
  }
  groups.changed()
  return group
}
