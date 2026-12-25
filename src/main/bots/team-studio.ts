import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { discoverStoredBotGroups } from './bot-group-runtime-registry'
import { teamPulse } from './team-pulse'
import type { BotGroupStore } from './bot-group-store'
import { studioRemoteId, type StudioDetail, type StudioTurn } from '../../shared/bots/team-studio'
import type { TeamEvent } from '../../shared/bots/team-audit'
import { operationUsage } from '../usage/model-usage-ledger'
import { sliceAtCodeUnitLimit } from '../../shared/text/surrogate-safe-text-slice'

// Resolve only through this room's dispatches. Never accept a client-supplied session or operation.
export function readStudioMember(
  store: BotGroupStore,
  groupId: string,
  memberId: string
): StudioDetail {
  const group = store.get(groupId)
  const remote = group.remoteMembers?.find((m) => studioRemoteId(m) === memberId)
  if (!group.teamWorkspace || (!remote && !group.members.some((m) => m.botId === memberId))) {
    throw new Error('该成员不在此项目团队中')
  }
  const dispatched: TeamEvent[] = []
  let before: number | undefined
  for (let i = 0; i < 5 && dispatched.length < 12; i++) {
    const page = store.readTeamHistory(groupId, before)
    dispatched.push(...page.events.filter((e) => e.kind === 'dispatch' && e.botId === memberId))
    if (!page.before) {
      break
    }
    before = page.before
  }
  const turns: StudioTurn[] = []
  let meterUnavailable = false
  for (const e of dispatched.slice(0, 12)) {
    if (!e.message || !e.operation) {
      continue
    }
    const msg = store.message(e.message)
    if (!msg || msg.groupId !== groupId || msg.threadId !== e.threadId) {
      continue
    }
    const turn = remote
      ? undefined
      : msg.turns.find(
          (t) => t.operationId === e.operation && t.sessionId === e.session && t.botId === memberId
        )
    const ask = remote
      ? msg.remoteAsks?.find(
          (a) => studioRemoteId(a) === memberId && `remote:${a.requestId}` === e.operation
        )
      : undefined
    if (!turn && !ask) {
      continue
    }
    const answer = ask?.reply?.kind === 'answer' ? ask.reply.text : turn?.reply
    const state =
      ask?.stopped || turn?.revoked || turn?.outcome === 'cancellation'
        ? '已停止'
        : turn?.error || ask?.state === 'failed' || (turn?.outcome && turn.outcome !== 'success')
          ? '失败'
          : ask?.reply || turn?.reply !== undefined
            ? '已结束'
            : '等待回复'
    let usage
    try {
      if (turn) {
        usage = operationUsage(turn.sessionId, turn.operationId)
      }
    } catch {
      meterUnavailable = true
    }
    turns.push({
      at: e.at,
      operation: e.operation,
      threadId: e.threadId,
      model: e.model,
      sender:
        e.senderName ??
        (msg.author.kind === 'bot' ? msg.author.name : msg.teamTaskId ? '任务看板' : '我'),
      body: sliceAtCodeUnitLimit(msg.text, 1200),
      answer: answer ? sliceAtCodeUnitLimit(answer, 2000) : undefined,
      state,
      ...usage
    })
  }
  return { turns, meterUnavailable }
}

export async function studioQuery(
  runtime: OrcaRuntimeService,
  params: { action: 'pulse' } | { action: 'studioMember'; groupId: string; memberId: string }
) {
  const groups = runtime.bots.enabled() ? await discoverStoredBotGroups(runtime) : null
  if (params.action === 'pulse') {
    return { teams: groups ? teamPulse(groups) : [] }
  }
  if (!groups) {
    throw new Error('团队不可用')
  }
  return readStudioMember(groups.store, params.groupId, params.memberId)
}
