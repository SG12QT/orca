import { callBotRpc, type BotOnHost } from '@/lib/bot-hosts'
import type { TeamEvent, UsageFact, UsagePage, AuditPage } from '../../../../shared/bots/team-audit'
import { getRepoIdFromWorktreeId } from '../../../../shared/worktree/id'

export type Row = {
  host: Host
  at: number
  event?: TeamEvent
  fact?: UsageFact
  failed: boolean
  parent?: string
  bot?: string
  model: string
}
type Member = { id: string; name: string; teamParentId?: string; launch?: { model?: string } }
type Host = BotOnHost['hostId']
export type Snapshot = {
  summary: {
    sessions: number
    totalTokens: number
    estimatedCostUsd: number | null
    hasUnpricedModels?: boolean
  }
  scanState: { enabled: boolean; isScanning: boolean; lastScanError?: string | null }
  recentSessions: {
    sessionId: string
    projectLabel: string
    model: string | null
    totalTokens: number
    lastActiveAt: string
  }[]
}
export type Data = {
  id: Host
  events: TeamEvent[]
  rows: Row[]
  issues: string[]
  snapshots: { name: string; data: Snapshot }[]
}
export function attribute(
  id: Host,
  events: TeamEvent[],
  facts: UsageFact[],
  members: Member[],
  room?: string
) {
  const people = new Map(members.map((m) => [m.id, m]))
  const dispatches = new Map(
    events.filter((e) => e.kind === 'dispatch' && e.operation).map((e) => [e.operation, e])
  )
  const failed = new Set(
    events
      .filter(
        (e) => (e.kind === 'failed' || (e.kind === 'reply' && e.result === 'failed')) && e.message
      )
      .map((e) => e.message)
  )
  const attached = new Set<string>()
  const rows: Row[] = []
  function add(event?: TeamEvent, fact?: UsageFact) {
    if (room && event?.groupId !== room) {
      return
    }
    const person = event?.botId ? people.get(event.botId) : undefined
    let ancestor = person
    const seen = new Set<string>()
    while (ancestor?.teamParentId && !seen.has(ancestor.id)) {
      seen.add(ancestor.id)
      ancestor = people.get(ancestor.teamParentId)
    }
    rows.push({
      host: id,
      event,
      fact,
      at: fact?.at ?? event?.at ?? 0,
      failed: !!event?.message && failed.has(event.message),
      bot: event?.bot ?? person?.name,
      parent: ancestor?.id ?? event?.botId,
      model: fact?.model ?? event?.model ?? '未提供'
    })
  }
  for (const fact of facts) {
    const found = fact.operation ? dispatches.get(fact.operation) : undefined
    const match = found?.session === fact.session ? found : undefined
    if (match?.operation) {
      attached.add(match.operation)
    }
    add(match, fact)
  }
  for (const e of dispatches.values()) {
    if (e.operation && !attached.has(e.operation)) {
      add(e)
    }
  }
  return rows
}
export async function collect(
  id: Host,
  room: string | undefined,
  signal: AbortSignal
): Promise<Data> {
  const issues: string[] = []
  async function walk<T extends AuditPage | UsagePage>(
    action: 'history' | 'usage',
    push: (page: T) => void
  ) {
    let before: number | undefined
    for (let page = 0; page < 50 && !signal.aborted; page++) {
      try {
        const result: T = await callBotRpc<T>(
          { hostId: id },
          'bots.project.resources',
          { action, before, ...(action === 'history' && room ? { groupId: room } : {}) },
          { timeoutMs: 16000 }
        )
        push(result)
        if (!result.before) {
          return
        }
        before = result.before
      } catch {
        issues.push(action === 'history' ? '执行记录不可用' : '模型明细不可用')
        return
      }
    }
    issues.push('记录过多，仅展示最近 50 页')
  }
  const events: TeamEvent[] = [],
    facts: UsageFact[] = []
  const snapshots: Data['snapshots'] = []
  const [members] = await Promise.all([
    callBotRpc<{ bots: Member[] }>({ hostId: id }, 'bots.list', {})
      .then((q) => q.bots)
      .catch(() => []),
    walk<AuditPage>('history', (p) => events.push(...p.events)),
    walk<UsagePage>('usage', (p) => facts.push(...p.records)),
    ...(room
      ? []
      : ['codexUsage', 'openCodeUsage'].map(async (prefix) => {
          const name = prefix === 'codexUsage' ? 'Codex' : 'OpenCode'
          try {
            const data = await callBotRpc<Snapshot>(
              { hostId: id },
              'usage.call',
              {
                method: `${prefix}:getSnapshot`,
                params: { scope: 'all', range: 'all', limit: 200 }
              },
              { timeoutMs: 25000 }
            )
            snapshots.push({ name, data })
          } catch {
            issues.push(`${name} 历史汇总不可用`)
          }
        }))
  ])
  return { id, events, rows: attribute(id, events, facts, members, room), issues, snapshots }
}
export function project(workspace: string) {
  return getRepoIdFromWorktreeId(workspace)
}
export function totals(rows: Row[]) {
  const facts = rows.flatMap((r) => (r.fact ? [r.fact] : []))
  function sum(field: 'total' | 'input' | 'output' | 'read' | 'write' | 'reasoning') {
    const values = facts.flatMap((f) => (f[field] === undefined ? [] : [f[field]]))
    return values.length ? values.reduce((a, b) => a + b, 0) : undefined
  }
  return {
    total: sum('total'),
    input: sum('input'),
    output: sum('output'),
    read: sum('read'),
    write: sum('write'),
    reasoning: sum('reasoning'),
    missing: rows.length - facts.length
  }
}
