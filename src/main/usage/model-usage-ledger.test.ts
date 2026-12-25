import { expect, it } from 'vitest'
import Database from '../sqlite/sync-database'
import { UsageLedger, acpUsage, codexUsage } from './model-usage-ledger'

const counts = {
  totalTokens: 14,
  inputTokens: 10,
  outputTokens: 4,
  cachedInputTokens: 6,
  reasoningOutputTokens: 2
}
it('stores only the last increment, deduplicates repeated provider frames and preserves session scope', () => {
  const db = new Database(':memory:')
  try {
    const ledger = new UsageLedger(db)
    for (const cumulative of [200, 200, 214]) {
      const r = codexUsage(
        'S',
        'T',
        { tokenUsage: { last: counts, total: { totalTokens: cumulative } } },
        100,
        'turn',
        'op'
      )
      if (!r) {
        throw new Error('missing report')
      }
      ledger.append(r)
      ledger.append({ ...r, session: 'another' })
    }
    expect(ledger.forOperation('S', 'op')).toEqual({ tokens: 28, input: 20, output: 8 })
    expect(ledger.forOperation('S', 'unknown')).toBeUndefined()
    expect(ledger.forOperation('another', 'op')?.tokens).toBe(28)
    const { records } = ledger.page()
    expect(records).toHaveLength(4)
    expect(records.reduce((a, r) => a + r.total, 0)).toBe(56)
    expect(records[0]).toMatchObject({ read: 6, reasoning: 2, level: 'request', turn: 'turn' })
  } finally {
    db.close()
  }
})
it('rejects incomplete, negative, or cumulative-only data and keeps ACP results at turn level', () => {
  expect(codexUsage('s', 't', { tokenUsage: { total: counts } }, 0, 'turn')).toBeUndefined()
  for (const raw of [null, {}, { ...counts, totalTokens: -1 }, { ...counts, inputTokens: 0.1 }]) {
    expect(acpUsage('s', 'opencode', 'op', 't', raw)).toBeUndefined()
  }
  expect(
    acpUsage('s', 'antigravity', 'op', 't', { ...counts, cachedWriteTokens: 2 })
  ).toMatchObject({ level: 'turn', write: 2, operation: 'op', total: 14 })
})
it('uses stable descending pagination even when new reports arrive', () => {
  const db = new Database(':memory:')
  try {
    const ledger = new UsageLedger(db)
    for (let i = 0; i < 502; i++) {
      const r = acpUsage('s', 'opencode', String(i), String(i), counts)
      if (r) {
        ledger.append(r)
      }
    }
    const page = ledger.page()
    expect(page.records).toHaveLength(500)
    const last = ledger.page(page.before)
    expect(last.records.map((r) => r.turn)).toEqual(['1', '0'])
    expect(last.before).toBeUndefined()
  } finally {
    db.close()
  }
})
