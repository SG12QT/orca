import Database from '../sqlite/sync-database'
import { join, isAbsolute } from 'node:path'
import type { UsageFact, UsagePage } from '../../shared/bots/team-audit'

// Provider observations never contain prompts or responses. Multiple host processes may
// see the same terminal result, so uniqueness is enforced by the host database.
export class UsageLedger {
  constructor(private readonly db: Database) {
    db.exec(
      'CREATE TABLE IF NOT EXISTS model_usage(seq INTEGER PRIMARY KEY AUTOINCREMENT, session TEXT NOT NULL, fact TEXT NOT NULL, payload TEXT NOT NULL, UNIQUE(session,fact))'
    )
  }
  append(record: UsageFact) {
    this.db
      .prepare('INSERT OR IGNORE INTO model_usage(session,fact,payload) VALUES (?,?,?)')
      .run(record.session, record.id, JSON.stringify(record))
  }
  forOperation(session: string, operation: string) {
    const row = this.db
      .prepare(`SELECT SUM(json_extract(payload,'$.total')) AS tokens,
 SUM(json_extract(payload,'$.input')) AS input, SUM(json_extract(payload,'$.output')) AS output
 FROM model_usage WHERE session=? AND json_extract(payload,'$.operation')=?`)
      .get(session, operation)
    return row?.tokens == null
      ? undefined
      : { tokens: Number(row.tokens), input: Number(row.input), output: Number(row.output) }
  }
  page(before = Number.MAX_SAFE_INTEGER): UsagePage {
    const rows = this.db
      .prepare('SELECT seq,payload FROM model_usage WHERE seq<? ORDER BY seq DESC LIMIT 501')
      .all(before)
    return {
      records: rows.slice(0, 500).map((r) => JSON.parse(String(r.payload)) as UsageFact),
      before: rows.length > 500 ? Number(rows[499].seq) : undefined
    }
  }
}
let writer: UsageLedger | undefined
function ledger() {
  const dir = process.env.ORCA_USER_DATA_PATH
  if (!dir || !isAbsolute(dir)) {
    return
  }
  if (!writer) {
    const db = new Database(join(dir, 'orca-usage.db'), { timeout: 100 })
    try {
      db.exec('PRAGMA journal_mode=WAL')
      writer = new UsageLedger(db)
    } catch (e) {
      db.close()
      throw e
    }
  }
  return writer
}
export function usagePage(before?: number) {
  const instance = ledger()
  if (!instance) {
    throw new Error('主机未启用用量记录')
  }
  return instance.page(before)
}
let warned = false
export function trackUsage(record: UsageFact | undefined) {
  if (!record) {
    return
  }
  try {
    ledger()?.append(record)
  } catch {
    if (!warned) {
      console.warn('[usage] local usage record could not be saved')
      warned = true
    }
  }
}
function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
}
const count = (v: unknown) =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : undefined
function counts(raw: unknown) {
  const d = obj(raw),
    input = count(d.inputTokens),
    output = count(d.outputTokens),
    total = count(d.totalTokens)
  if (input === undefined || output === undefined || total === undefined) {
    return
  }
  return {
    input,
    output,
    total,
    read: count(d.cachedInputTokens ?? d.cachedReadTokens),
    write: count(d.cachedWriteTokens),
    reasoning: count(d.reasoningOutputTokens ?? d.thoughtTokens)
  }
}
export function codexUsage(
  session: string,
  thread: string,
  raw: unknown,
  at: number,
  active: string | undefined,
  operation?: string
): UsageFact | undefined {
  const p = obj(raw),
    u = obj(p.tokenUsage)
  const turn = typeof p.turnId === 'string' ? p.turnId : active
  const last = counts(u.last),
    sum = count(obj(u.total).totalTokens)
  // Only count the last increment. Never add the context size or a cumulative snapshot.
  if (!turn || !last || !last.total || sum === undefined) {
    return
  }
  return {
    ...last,
    session,
    at,
    turn,
    operation,
    agent: 'codex',
    model: typeof p.model === 'string' ? p.model : undefined,
    level: 'request',
    id: JSON.stringify([thread, turn, sum])
  }
}
export function acpUsage(
  session: string,
  agent: string,
  operation: string,
  turn: string,
  raw: unknown
): UsageFact | undefined {
  const values = counts(raw)
  if (!values) {
    return
  }
  return {
    ...values,
    at: Date.now(),
    session,
    agent,
    operation,
    turn,
    level: 'turn',
    id: JSON.stringify([agent, operation, turn])
  }
}

export function operationUsage(session: string, operation: string) {
  return ledger()?.forOperation(session, operation)
}
