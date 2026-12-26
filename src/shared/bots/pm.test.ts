import { expect, it } from 'vitest'
import { demoPlan, demoNext } from './pm-demo'
import { capped, commandPm, pmRoles, startPm, type Run } from './pm-engine'
import { blankBook, plan } from './pm-schema'
import { ProjectTeam, taskSeat } from './project-team'
function run(text = '复杂 AscendC 开发', review = false, calls = 16, tokenLimit = 0) {
  const draft = demoPlan(text)
  return startPm(
    { ...blankBook(), draft, calls, tokenLimit },
    { planId: draft.id, version: 0, writes: true, review },
    pmRoles(draft),
    ['复杂开发']
  )
}
function advance(s: Run) {
  for (let i = 0; i < 100; i++) {
    const n = demoNext(s)
    if (n === s) {
      return s
    }
    ProjectTeam.parse(n)
    s = n
  }
  throw new Error('循环')
}
it('plans one specialist, a pair or parallel research and replays only affected descendants', () => {
  expect(run('分析 PyPTO').seats).toHaveLength(1)
  expect(run('修复故障').seats).toHaveLength(2)
  const s = advance(run())
  expect(s.pm.phase).toBe('delivered')
  expect(s.pm.used).toBe(11)
  expect(s.tasks.filter((t) => t.replaces).map((t) => t.replaces)).toEqual([4, 5, 6, 7, 8])
  expect(s.pm.spent).toBe(1320)
  expect(commandPm(s, { op: 'accept' }).pm.phase).toBe('closed')
})
it('gates writes by approved running step, version, scope and dependency order', () => {
  const s = run()
  const draft = s.pm.plan,
    a = { planId: draft.id, version: 0, writes: false, review: false }
  expect(() => startPm({ ...blankBook(), draft }, a, pmRoles(draft))).toThrow()
  expect(() =>
    startPm({ ...blankBook(), draft, version: 1 }, { ...a, writes: true }, pmRoles(draft))
  ).toThrow()
  expect(() =>
    startPm({ ...blankBook(), draft, enabled: ['PyPTO'] }, { ...a, writes: true }, pmRoles(draft))
  ).toThrow()
  expect(() => plan.parse({ ...draft, steps: [{ ...draft.steps[0], after: [1] }] })).toThrow()
  expect(() => plan.parse({ ...draft, steps: [{ ...draft.steps[0], write: true }] })).toThrow()
  expect(taskSeat(s, '复杂开发', 4).access).toBe('review')
  let next = s
  for (let i = 0; i < 7; i++) {
    next = demoNext(next)
  }
  expect(taskSeat(next, '复杂开发', 4).approval).toBe('auto')
  expect(taskSeat(next, '复杂开发', 3).access).toBe('review')
})
it('pauses at budget and checkpoints, preserves rework and stops future dispatch', () => {
  const s = advance(run('修复', false, 1))
  expect(capped(s.pm)).toBe(true)
  expect(advance(commandPm(s, { op: 'extend' })).pm.phase).toBe('delivered')
  expect(advance(run('修复', false, 8, 50)).pm.used).toBe(1)
  const held = advance(run('只读', true))
  expect(held.tasks[0].status).toBe('verify')
  const redo = commandPm(held, { op: 'redo', task: 1, reason: '补证据' })
  expect(advance(commandPm(redo, { op: 'pause' })).pm.used).toBe(1)
  expect(commandPm(advance(redo), { op: 'pass', task: 2 }).pm.phase).toBe('delivered')
  expect(advance(commandPm(redo, { op: 'stop' })).pm.phase).toBe('cancelled')
})
