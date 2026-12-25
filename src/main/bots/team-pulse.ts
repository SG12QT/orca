import type { BotGroupRuntime } from './bot-group-runtime'
import { isGroupTurnStopped } from './bot-group-stopped-turn'
export function teamPulse(groups: BotGroupRuntime) {
  const teams = groups.store.list().filter((g) => g.teamWorkspace)
  const people = new Map(groups.runtime.bots.list().map((bot) => [bot.id, bot]))
  const pending = groups.store.readTeamOpen().filter((e) => {
    const msg = e.message ? groups.store.message(e.message) : undefined
    if (!msg || msg.groupId !== e.groupId) {
      return false
    }
    if (e.link === 'remote') {
      return msg.remoteAsks?.some(
        (a) =>
          `remote:${a.requestId}` === e.operation && !a.stopped && !a.reply && a.state !== 'failed'
      )
    }
    const turn = msg.turns.find((t) => t.operationId === e.operation)
    return (
      turn &&
      turn.reply === undefined &&
      !turn.error &&
      !turn.outcome &&
      !turn.revoked &&
      !isGroupTurnStopped(groups, msg, turn)
    )
  })
  return teams.map((group) => {
    const { events } = groups.store.readTeamHistory(group.id)
    const signals = events
      .filter(
        (e) =>
          e.kind === 'dispatch' ||
          e.kind === 'reply' ||
          e.kind === 'running' ||
          e.kind === 'accepted' ||
          e.kind === 'done'
      )
      .slice(0, 32)
      .map(
        ({
          at,
          kind,
          botId,
          task,
          key,
          operation,
          link,
          senderId,
          senderName,
          attempt,
          round,
          replaces
        }) => ({
          at,
          kind,
          botId,
          task,
          key,
          operation,
          link,
          senderId,
          senderName,
          attempt,
          round,
          replaces
        })
      )
    return {
      group,
      signals,
      capturedAt: Date.now(),
      updatedAt: events[0]?.at ?? group.createdAt,
      active: pending.filter((e) => e.groupId === group.id),
      members: group.members.map(({ botId }) => ({
        id: botId,
        name: people.get(botId)?.name ?? '已退出成员',
        agent: people.get(botId)?.agent,
        avatar: people.get(botId)?.avatar ?? null,
        avatarColor: people.get(botId)?.avatarColor,
        avatarOutfit: people.get(botId)?.avatarOutfit,
        paused: people.get(botId)?.paused,
        model: people.get(botId)?.launch?.model
      }))
    }
  })
}
