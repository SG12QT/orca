import { describe, expect, it } from 'vitest'
import { ProjectTeam, TeamAction, checkConfig, type TeamTask } from './project-team'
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
