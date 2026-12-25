import type { TeamEvent } from './team-audit'
export type StudioTurn = {
  at: number
  operation: string
  threadId?: string
  sender: string
  body: string
  answer?: string
  state: string
  model?: string
  tokens?: number
  input?: number
  output?: number
}
export type StudioDetail = { turns: StudioTurn[]; meterUnavailable: boolean }
export function studioRemoteId(member: { environmentId: string; botId: string }) {
  return `remote:${member.environmentId}:${member.botId}`
}
export type StudioSignal = Pick<
  TeamEvent,
  | 'at'
  | 'kind'
  | 'botId'
  | 'task'
  | 'key'
  | 'operation'
  | 'link'
  | 'senderId'
  | 'senderName'
  | 'attempt'
  | 'round'
  | 'replaces'
>
