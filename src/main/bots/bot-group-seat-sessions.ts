import { randomUUID } from 'node:crypto'
import type { Bot } from '../../shared/bot-types'
import type { BotGroupMember, BotGroup } from '../../shared/bots/bot-group'
import type { BotGroupRuntime } from './bot-group-runtime'
import { startBotSession } from './bot-chat-session'
import { followNewBotGroupSeats } from './bot-home-permission-sync'
import { closeMemberChat } from './bot-mail-chat'

/** One background native session per bot; if any fails to start, the others close. */
export async function startMembers(
  groups: BotGroupRuntime,
  bots: readonly Bot[],
  workspace?: BotGroup['teamWorkspace']
): Promise<BotGroupMember[]> {
  const started = await Promise.allSettled(
    bots.map(async (bot) => ({
      botId: bot.id,
      sessionId: await startBotSession(groups.runtime, bot, {
        sessionId: `bot-group-member-${randomUUID()}`,
        background: true,
        ...(workspace ? { teamWorkspaceId: workspace.id } : {})
      })
    }))
  )
  const members = started.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))
  const failed = started.find((result) => result.status === 'rejected')
  if (failed) {
    await closeSessions(groups, members)
    throw failed.reason
  }
  // Not awaited: the save waits on the bot controller, whose delete waits on this group's queue.
  if (!workspace) {
    void followNewBotGroupSeats(groups.runtime, bots, members)
  }
  return members
}

export const closeSessions = async (
  groups: BotGroupRuntime,
  sessions: readonly BotGroupMember[]
) => {
  // Settled, so one session that will not close never leaves the others open.
  await Promise.allSettled(sessions.map((member) => closeMemberChat(groups.runtime, member)))
}

/** Each room remembers the sessions that left it, so its Session History rows still open it. */
export function withFormerSessions(previous: BotGroup, next: BotGroup): BotGroup {
  type Room = Pick<BotGroup, 'members' | 'formerSessionIds'>
  const remember = <T extends Room>(room: T, before: Room | undefined): T => {
    const left = (before?.members ?? [])
      .map((member) => member.sessionId)
      .filter((sessionId) => !room.members.some((member) => member.sessionId === sessionId))
    return left.length === 0
      ? room
      : { ...room, formerSessionIds: [...(room.formerSessionIds ?? []), ...left] }
  }
  const team = next.team
  const retained = (id: string) => next.members.some((m) => m.botId === id)
  return {
    ...remember(next, previous),
    ...(team
      ? {
          team: {
            ...team,
            seats: team.seats.filter((s) => retained(s.botId)),
            tasks: team.tasks?.map((t) =>
              !retained(t.botId) && !['done', 'cancelled'].includes(t.status)
                ? { ...t, status: 'cancelled' as const, result: '成员已离开团队' }
                : t
            )
          }
        }
      : {}),
    ...(next.threads && {
      threads: next.threads.map((thread) =>
        remember(
          thread,
          previous.threads?.find((entry) => entry.id === thread.id)
        )
      )
    })
  }
}
