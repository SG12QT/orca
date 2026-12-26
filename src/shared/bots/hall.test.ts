import { it, expect } from 'vitest'
import { ProjectTeam, taskSeat } from './project-team'
import { demoHall, demoNext } from './hall-demo'
import { commandHall, transitionHall } from './hall-engine'
import { createHall, rank, type State } from './hall-state'
import { hallPrompt } from './hall-prompt'
import { readyTask } from './project-team-tasks'
function run(s: State) {
  for (let i = 0; i < 100; i++) {
    const next = demoNext(s)
    if (next === s) {
      return s
    }
    s = ProjectTeam.parse(next) as State
  }
  throw new Error('loop')
}
const start = { op: 'start', writes: true, review: false } as const
it.each(['PyPTO', '性能', '知识', '修复', '测试', '审查', 'AscendC'])(
  'routes %s without a manual pick',
  (text) => {
    const s = run(demoHall(text))
    expect(s.hall.phase).toBe('approval')
    expect(s.hall.teams.find((u) => u.id === s.hall.primary)?.name).toContain(text)
    expect(s.tasks.filter((t) => t.hallStep?.kind === 'bid')).toHaveLength(7)
    expect(readyTask(s.tasks)).toBeUndefined()
    expect(() => commandHall(s, { ...start, writes: false })).toThrow()
    const done = run(commandHall(s, start))
    expect(done.hall.phase).toBe('delivered')
    expect(done.tasks.filter((t) => t.replaces)).toHaveLength(3)
    expect(commandHall(done, { op: 'accept' }).hall.closed).toBeTruthy()
  }
)
it('isolates writes, supports manual review, downstream invalidation and pause', () => {
  const s = commandHall(run(demoHall('PyPTO')), { ...start, review: true })
  const active = demoNext(s)
  const t = active.tasks.find((x) => x.status === 'running')!
  expect(hallPrompt(active, t)).toContain(t.hallStep!.scope)
  expect(taskSeat(active, t.botId, t.id)).toMatchObject({ access: 'work', approval: 'ask' })
  expect(taskSeat(active, t.botId).access).toBe('review')
  const check = run(active)
  expect(check.tasks.find((x) => x.id === t.id)?.status).toBe('verify')
  const redo = commandHall(check, { op: 'redo', task: t.id, reason: '补齐证据' })
  expect(redo.tasks.filter((x) => x.replaces)).toHaveLength(7)
  expect(
    run(commandHall(redo, { op: 'pause' })).tasks.filter(
      (x) => x.status === 'verify' && !x.superseded
    )
  ).toHaveLength(0)
  expect(
    run(commandHall(check, { op: 'pass', task: t.id })).tasks.some((x) => x.status === 'verify')
  ).toBeTruthy()
})
it('fails closed on duplicate identity, malformed responses and unauthorized jobs', () => {
  const s = demoHall('审查')
  expect(() => createHall('x', [s.hall.teams[0], s.hall.teams[0]])).toThrow()
  const failed = transitionHall(s, { ...s.tasks[0], status: 'done' }, 'invalid')
  expect(failed.tasks[0].status).toBe('failed')
  let p = commandHall(failed, { op: 'retry', task: 1 })
  while (p.hall.phase !== 'planning') {
    p = demoNext(p)
  }
  const plan = readyTask(p.tasks)!
  const bad = transitionHall(
    p,
    { ...plan, status: 'done' },
    JSON.stringify({
      message: 'test',
      jobs: [{ member: 1, title: 'test', detail: 'x', scope: 'x', after: [], write: true }]
    })
  )
  expect(bad.tasks[plan.id - 1].status).toBe('failed')
  expect(readyTask(commandHall(bad, { op: 'cancel' }).tasks)).toBeUndefined()
})
it('reviews a revised read-only plan and accounts for prior deliveries', () => {
  const s = run(demoHall('修复'))
  const r = run(commandHall(s, { op: 'revise', reason: '只读' }))
  const delivered = run(commandHall(r, { ...start, writes: false }))
  expect(delivered.hall.phase).toBe('delivered')
  const u = s.hall.teams[0]
  expect(rank({ ...u, accepted: 3, firstPass: 3 }, 90)).toBeGreaterThan(rank({ ...u, load: 2 }, 90))
})

it('coordinator sends a conflicting plan back to that leader before any work', () => {
  let p = demoHall('PyPTO')
  for (let i = 0; i < 40 && readyTask(p.tasks)?.hallStep?.kind !== 'ratify'; i++) {
    p = demoNext(p)
  }
  const t = readyTask(p.tasks)!
  const returned = transitionHall(
    p,
    { ...t, status: 'done' },
    JSON.stringify({ message: '调整接口', redo: t.dependsOn[1] })
  )
  expect(readyTask(returned.tasks)?.feedback).toBe('调整接口')
  expect(run(returned).hall.phase).toBe('approval')
})
