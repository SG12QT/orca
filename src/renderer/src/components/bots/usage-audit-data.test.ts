import { expect, it, vi } from 'vitest'
import { attribute, totals } from './usage-audit-data'
import type { TeamEvent, UsageFact } from '../../../../shared/bots/team-audit'
vi.mock('@/lib/bot-hosts', () => ({ callBotRpc: vi.fn() }))
const event: TeamEvent = {
  kind: 'dispatch',
  at: 7,
  workspace: 'r::/repo',
  room: 'a',
  groupId: 'g',
  operation: 'one',
  session: 's',
  botId: 'p',
  message: 'msg',
  attempt: 2
}
const fact: UsageFact = {
  at: 9,
  agent: 'codex',
  turn: 't',
  session: 's',
  id: 'i',
  operation: 'one',
  level: 'request',
  input: 13,
  output: 5,
  total: 18,
  read: 7,
  reasoning: 2
}
it('attributes only exact session-operation pairs without counting nested token metrics twice', () => {
  const rows = attribute(
    'local',
    [event, { ...event, kind: 'failed' }],
    [fact, { ...fact, session: 'wrong' }, { ...fact, operation: 'wrong' }],
    [
      { id: 'p', name: 'child', teamParentId: 'a' },
      { id: 'a', name: 'parent' }
    ],
    'g'
  )
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatchObject({ parent: 'a', failed: true, event: { attempt: 2 } })
  expect(totals(rows)).toMatchObject({ total: 18, missing: 0, read: 7, reasoning: 2 })
})
it('keeps unknowns separate from zero, and filters other rooms', () => {
  expect(totals(attribute('local', [event], [], []))).toMatchObject({
    missing: 1,
    total: undefined
  })
  expect(attribute('local', [event], [fact], [], 'other')).toEqual([])
})
