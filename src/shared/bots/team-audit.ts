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
  operation?: string
  message?: string
  result?: string
  model?: string
}
export type AuditPage = { events: TeamEvent[]; before?: number }
