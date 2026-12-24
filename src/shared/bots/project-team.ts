import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import { agentChatPermissionModes } from '../agent-launch/permissions/agent-chat-permission-support'

export const TeamSeat = lazyZodSchema(() =>
  z.object({
    botId: z.string().min(1),
    role: z.string().trim().min(1).max(48),
    access: z.enum(['discussion', 'review', 'work']),
    approval: z.enum(['ask', 'accept-edits', 'auto'])
  })
)
export type TeamSeat = z.infer<typeof TeamSeat>
export const TeamConfig = lazyZodSchema(() =>
  z.object({
    mode: z.enum(['discussion', 'execution']),
    seats: z.array(TeamSeat).max(32)
  })
)
export type TeamConfig = z.infer<typeof TeamConfig>
export const ProjectTeam = lazyZodSchema(() => TeamConfig.extend({}))
export type ProjectTeam = z.infer<typeof ProjectTeam>
export const TeamAction = lazyZodSchema(() =>
  z.discriminatedUnion('kind', [z.object({ kind: z.literal('configure'), config: TeamConfig })])
)
export type TeamAction = z.infer<typeof TeamAction>

export function seatFor(team: TeamConfig | undefined, botId: string): TeamSeat {
  return (
    team?.seats.find((seat) => seat.botId === botId) ?? {
      botId,
      role: '成员',
      access: 'discussion',
      approval: 'ask'
    }
  )
}
export function teamApprovals(agent: string): TeamSeat['approval'][] {
  return (agentChatPermissionModes(agent)?.modes ?? []).filter((mode) => mode !== 'full-access')
}

export function checkConfig(
  config: TeamConfig,
  bots: readonly { id: string; agent: string }[]
): void {
  if (
    config.seats.length !== bots.length ||
    new Set(config.seats.map((s) => s.botId)).size !== bots.length
  ) {
    throw new Error('成员已变化，请重新设置分工')
  }
  for (const seat of config.seats) {
    const bot = bots.find((b) => b.id === seat.botId)
    if (
      !bot ||
      (seat.access !== 'work' && seat.approval !== 'ask') ||
      (seat.access !== 'discussion' && !teamApprovals(bot.agent).includes(seat.approval))
    ) {
      throw new Error('成员或审批方式不可用')
    }
  }
}
