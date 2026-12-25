import { it, expect } from 'vitest'
import { randomUUID } from 'node:crypto'
import { commandTeam, runTasks } from './leader-engine'
import { transitionTeam } from './leader-transition'
import { readyTask } from './project-team-tasks'
import { ProjectTeam, type TeamTask } from './project-team'
import type { Order } from './leader-schema'
function setup() {
  let team: ProjectTeam = { mode: 'discussion', seats: [] }
  function command(a: Order) {
    team = ProjectTeam.parse(commandTeam(team, a, randomUUID))
  }
  command({
    op: 'bind',
    unit: {
      name: 'AscendC 算子研发组',
      area: '算子开发',
      leader: 'A',
      positions: ['A', 'B', 'C'].map((botId) => ({ botId, role: botId }))
    },
    workers: ['B', 'A'],
    policy: 'select',
    parallelism: 2
  })
  command({ op: 'say', text: '分析算子 UT 注册并修复，先给我看方案' })
  const next = () => readyTask(team.tasks ?? [], team.parallelism)
  function reply(task: TeamTask, status: TeamTask['status'], raw = 'ok') {
    team = ProjectTeam.parse(
      transitionTeam(team, { ...task, status, result: raw.slice(-1600) }, raw, randomUUID)
    )
  }
  return { get: () => team, command, next, reply }
}
const plan = {
  reply: '排查后再修复',
  steps: [
    { title: '定位', detail: '复现', after: [], member: 2, review: false, topic: '根因' },
    { title: '方案', detail: '设计', after: [], member: 3, review: true, topic: '设计' },
    { title: '修复', detail: '实现', after: [1, 2], member: 2, review: false, topic: '开发' }
  ]
}
it('does not start the plan, grant leader edits or reuse approvals after rework', () => {
  const { get, next, command, reply } = setup()
  expect(get().seats[0].access).toBe('review')
  reply(next()!, 'done', `${JSON.stringify(plan)}\nTEAM_DONE`)
  expect(next()).toBeUndefined()
  command({ op: 'control', command: 'start' })
  const first = next()!
  reply(first, 'running')
  const second = next()!
  expect(second.botId).toBe('C')
  reply(second, 'verify', 'v1')
  reply(first, 'done')
  expect(next()).toBeUndefined()
  const approve = { op: 'review', task: 3, version: 1, decision: 'approve', reason: '' } as const
  command({ ...approve, decision: 'redo', reason: '补充边界' })
  const revised = next()!
  expect(revised.replaces).toBe(3)
  reply(revised, 'verify', 'v2')
  expect(() => command(approve)).toThrow()
  expect(next()).toBeUndefined()
  command({ ...approve, task: revised.id, version: 2 })
  expect(next()?.title).toBe('修复')
  expect(get().tasks?.[2].result).toBe('v1')
  command({ op: 'control', command: 'pause' })
  expect(next()).toBeUndefined()
  command({ op: 'control', command: 'resume' })
  reply(next()!, 'done')
  expect(next()?.directive?.kind).toBe('report')
  reply(next()!, 'done')
  expect(get().office?.active).toBeUndefined()
})
it('rejects a forward dependency instead of dispatching a partial plan', () => {
  const { get, next, reply } = setup()
  reply(next()!, 'done', JSON.stringify({ ...plan, steps: [{ ...plan.steps[0], after: [1] }] }))
  expect(runTasks(get())).toHaveLength(0)
  expect(next()).toBeUndefined()
})
