export type TeamEvent = {
  at: number
  kind: string
  groupId: string
  threadId?: string
  workspace: string
  room: string
  run?: string
  task?: number
  key?: string
  title?: string
  dependsOn?: number[]
  attempt?: number
  botId?: string
  bot?: string
  agent?: string
  session?: string
  senderId?: string
  senderName?: string
  link?: 'ask' | 'tell' | 'answer' | 'mention' | 'post' | 'remote'
  round?: number
  replaces?: number
  workflowName?: string
  superseded?: boolean
  paused?: boolean
  checkpoint?: boolean
  feedback?: string
  workflowVersion?: number
  operation?: string
  message?: string
  result?: string
  model?: string
}
export type AuditPage = { events: TeamEvent[]; before?: number }
export type UsageFact = {
  id: string
  at: number
  session: string
  operation?: string
  agent: string
  model?: string
  turn: string
  level: 'request' | 'turn'
  total: number
  input: number
  output: number
  read?: number
  write?: number
  reasoning?: number
}
export type UsagePage = { records: UsageFact[]; before?: number }
