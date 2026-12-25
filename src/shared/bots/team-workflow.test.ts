import { expect, it } from 'vitest'
import { applyFlow, validateSteps } from './team-workflow'
import { changeTasks, readyTask } from './project-team-tasks'
import type { ProjectTeam } from './project-team'

it('keeps reviewed stages blocked, snapshots templates and forks only downstream on rework', () => {
  const team: ProjectTeam = {
    mode: 'execution',
    seats: ['a', 'b'].map((botId) => ({ botId, role: botId, approval: 'ask', access: 'review' }))
  }
  const steps = [[], [1], [1], [2, 3]].map((dependsOn, i) => ({
    botId: i === 1 ? 'b' : 'a',
    title: String(i),
    detail: '',
    dependsOn,
    checkpoint: i === 1
  }))
  expect(() => validateSteps([{ ...steps[0], dependsOn: [1] }])).toThrow()
  const save = applyFlow(team, { kind: 'saveFlow', name: '验收', steps }, () => 'flow', ['a', 'b'])
  const plan = applyFlow(save, { kind: 'planFlow', id: 'flow', version: 1 }, () => 'run', [
    'a',
    'b'
  ])
  const control = (state: ProjectTeam, c: 'start' | 'pause' | 'resume') =>
    applyFlow(state, { kind: 'controlFlow', control: c, run: 'run' }, () => 'unused', ['a', 'b'])
  const queued = control(plan, 'start')
  expect(readyTask(control(queued, 'pause').tasks!)).toBeUndefined()
  expect(readyTask(control(control(queued, 'pause'), 'resume').tasks!)?.id).toBe(1)
  const tasks = queued.tasks!
  tasks[0].status = 'done'
  tasks[1].status = 'verify'
  tasks[1].result = '原版'
  tasks[2].status = 'done'
  expect(readyTask(tasks)).toBeUndefined()
  const retry = applyFlow(
    queued,
    { kind: 'rework', run: 'run', task: 2, reason: '修复' },
    () => 'unused',
    ['a', 'b']
  )
  expect(retry.tasks?.map((t) => t.dependsOn)).toEqual([[], [1], [1], [2, 3], [1], [5, 3]])
  expect(retry.tasks?.[1]).toMatchObject({ superseded: true, result: '原版' })
  expect(retry.tasks?.[4]).toMatchObject({
    status: 'draft',
    feedback: '修复',
    round: 2,
    checkpoint: true
  })
  expect(() => changeTasks(retry, { kind: 'accept', id: 2 })).toThrow()
  expect(readyTask(control(retry, 'start').tasks!)?.id).toBe(5)
  expect(() =>
    applyFlow(save, { kind: 'planFlow', id: 'flow', version: 2 }, () => 'run', ['a', 'b'])
  ).toThrow()
  expect(() => control({ ...plan, mode: 'discussion' }, 'start')).toThrow()
})
