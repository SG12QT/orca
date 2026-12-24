import { describe, expect, it } from 'vitest'
import { ProjectTeam, TeamAction, checkConfig, taskSeat, type TeamTask } from './project-team'
import { matchTeamMember } from './project-team-match'
import { changeTasks, readyTask, taskVerdict } from './project-team-tasks'

function board(): ProjectTeam {
  const team = ProjectTeam.parse({
    mode: 'execution',
    seats: [
      { botId: 'a', role: '开发', access: 'work', approval: 'auto' },
      { botId: 'b', role: '复核', access: 'review', approval: 'ask' },
      { botId: 'c', role: '观察', access: 'discussion', approval: 'ask' }
    ]
  })
  for (const botId of ['a', 'b']) {
    const draft = { title: 'Task', detail: '', botId, dependsOn: botId === 'a' ? [] : [1] }
    team.tasks = changeTasks(team, { kind: 'create', draft })
  }
  team.tasks = changeTasks(team, { kind: 'start' })
  return team
}
describe('project task dependencies', () => {
  it('limits a developer acting as curator to review without changing their other seat', () => {
    const team = { ...board(), curatorBotId: 'a' }
    team.tasks = changeTasks(team, {
      kind: 'create',
      draft: { botId: 'b', title: 'review', detail: '', dependsOn: [] }
    })
    expect(taskSeat(team, 'a', 4)).toMatchObject({ access: 'review', approval: 'ask' })
    expect(taskSeat(team, 'a', 1)).toMatchObject({ access: 'work', approval: 'auto' })
    expect(taskSeat(team, 'c', 4).access).toBe('discussion')
  })
  it('matches by specialty without selecting a paused or unauthorized developer', () => {
    const team = board()
    const bots = [
      { id: 'a', name: 'Forge-A' },
      { id: 'b', name: 'Athena' },
      { id: 'c', name: 'Tesla' }
    ]
    expect(matchTeamMember(team, bots, '知识提炼', '')?.id).toBe('b')
    expect(matchTeamMember(team, bots, '回归测试', '')?.id).not.toBe('c')
    expect(
      matchTeamMember(team, [{ ...bots[0], paused: true }, ...bots.slice(1)], '修复', '')
    ).toBeUndefined()
  })
  it('runs independent members concurrently while serializing each member and respecting capacity', () => {
    const tasks = board().tasks!
    const running: TeamTask = { ...tasks[0], status: 'running' }
    const queued = [
      running,
      { ...tasks[0], id: 3 },
      tasks[1],
      { ...tasks[1], id: 4, dependsOn: [] }
    ]
    expect(readyTask(queued)).toBeUndefined()
    expect(readyTask(queued, 2)?.id).toBe(4)
    expect(readyTask([...queued, { ...queued[3], status: 'running' }], 2)).toBeUndefined()
  })
  it('schedules exactly one dependent knowledge review and never recurses or unlocks on failure', () => {
    const team = { ...board(), curatorBotId: 'b', tasks: [] as TeamTask[] }
    team.tasks = changeTasks(team, {
      kind: 'create',
      draft: { botId: 'a', title: 'work', detail: '', dependsOn: [] }
    })
    expect(team.tasks).toHaveLength(2)
    expect(team.tasks[1]).toMatchObject({ digestFor: 1, dependsOn: [1], botId: 'b' })
    team.tasks = changeTasks(team, { kind: 'start', id: 1 })
    expect(team.tasks[1].status).toBe('waiting')
    team.tasks[0].status = 'failed'
    expect(readyTask(team.tasks, 4)).toBeUndefined()
    team.tasks[0].status = 'done'
    expect(readyTask(team.tasks, 4)?.id).toBe(2)
    expect(
      changeTasks(team, {
        kind: 'create',
        draft: { botId: 'b', title: 'notes', detail: '', dependsOn: [] }
      })
    ).toHaveLength(3)
  })
  it('restores a reserved task without double-dispatch and waits for all prerequisites', () => {
    const team = board()
    expect(readyTask(team.tasks ?? [])?.botId).toBe('a')
    const tasks = team.tasks ?? []
    const busy: TeamTask = {
      ...tasks[0],
      status: 'running',
      messageId: '5ac8276d-96d8-4ab2-9502-45403295ea74'
    }
    const restored = ProjectTeam.parse(
      JSON.parse(JSON.stringify({ ...team, tasks: [busy, tasks[1]] }))
    )
    expect(readyTask(restored.tasks ?? [])).toBeUndefined()
    const success = taskVerdict({ reply: 'changed\nTEAM_DONE', outcome: 'success' }, false)
    expect(success).toBe('done')
    expect(readyTask([{ ...busy, status: success }, tasks[1]])?.botId).toBe('b')
    expect(
      readyTask([
        { ...busy, status: success },
        { ...tasks[1], dependsOn: [1, 3] },
        { ...busy, id: 3, status: 'failed' }
      ])
    ).toBeUndefined()
  })
  it('never unlocks on failure, cancellation, ambiguous provider results or blocked work', () => {
    const report = { reply: 'TEAM_DONE', outcome: 'success' as const }
    expect(taskVerdict(report, true)).toBe('cancelled')
    expect(taskVerdict({ ...report, outcome: 'failure' }, false)).toBe('failed')
    expect(taskVerdict({ ...report, reply: 'not ready\nTEAM_BLOCKED' }, false)).toBe('failed')
    expect(taskVerdict({ reply: 'TEAM_DONE' }, false)).toBe('verify')
    expect(taskVerdict({ ...report, reply: 'TEAM_DONE\nnot ready' }, false)).toBe('verify')
    const team = board()
    const tasks = team.tasks ?? []
    tasks[0].status = 'verify'
    expect(readyTask(tasks)).toBeUndefined()
    expect(readyTask(changeTasks(team, { kind: 'accept', id: 1 }))?.id).toBe(2)
    tasks[0].status = 'failed'
    expect(() => changeTasks(team, { kind: 'accept', id: 1 })).toThrow()
    expect(readyTask(changeTasks(team, { kind: 'start', id: 1 }))?.id).toBe(1)
  })
  it('rejects an unauthorized assignee, forward edges and incompatible approvals', () => {
    const team = board()
    const draft = { botId: 'a', title: 'X', detail: '', dependsOn: [3] }
    expect(() => changeTasks(team, { kind: 'create', draft })).toThrow()
    expect(() =>
      changeTasks(team, { kind: 'create', draft: { ...draft, botId: 'c', dependsOn: [] } })
    ).toThrow()
    expect(() => changeTasks({ ...team, mode: 'discussion' }, { kind: 'start', id: 1 })).toThrow()
    const bots = [
      { id: 'a', agent: 'codex' },
      { id: 'b', agent: 'antigravity' },
      { id: 'c', agent: 'opencode' }
    ]
    checkConfig(team, bots)
    expect(() => checkConfig(team, [{ id: 'a', agent: 'opencode' }, bots[1], bots[2]])).toThrow()
    expect(TeamAction.safeParse({ kind: 'start', id: 0 }).success).toBe(false)
  })
})
