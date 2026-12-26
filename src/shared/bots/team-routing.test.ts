import { it, expect } from 'vitest'
import { randomUUID } from 'node:crypto'
import { commandTeam, runTasks, leadPrompt } from './leader-engine'
import { transitionTeam } from './leader-transition'
import { ProjectTeam, taskSeat, type TeamTask } from './project-team'
import { readyTask } from './project-team-tasks'
import { recommendTeams, resolvePartners, supportsUnit } from './team-routing'
import type { Unit } from './leader-schema'
const units: Unit[] = [
  'PyPTO 研究组',
  '算子性能优化组',
  '算子测试与兼容性组',
  '代码与 PR 审查组',
  '知识与 Skill 研究组',
  '算子问题定位与修复组'
].map((name, i) => ({
  id: randomUUID(),
  name,
  area: name,
  leader: 'lead',
  positions: [
    { botId: 'lead', role: '负责人' },
    { botId: 'p', role: `专家${i}` },
    { botId: 'q', role: `验证${i}` }
  ]
}))
const [main, perf, qa] = units
const lib = { version: 3, units }
const req = { version: 3, ids: [perf.id!, qa.id!] }
const bots = ['lead', 'p', 'q'].map((teamParentId, i) => ({
  id: `bot${i}`,
  teamParentId,
  teamRepoId: 'repo'
}))
const base: ProjectTeam = {
  mode: 'execution',
  parallelism: 3,
  office: {
    name: main.name,
    area: main.area,
    unitId: main.id,
    leader: 'bot0',
    policy: 'select',
    events: []
  },
  seats: bots.map(({ id }) => ({
    botId: id,
    access: id === 'bot0' ? 'review' : 'work',
    approval: id === 'bot0' ? 'ask' : 'auto',
    role: id
  }))
}
const resolve = () => resolvePartners(base, lib, req, bots, 'repo')
it('ranks domain before complementary testing and performance', () => {
  expect(recommendTeams('PyPTO 性能优化并补充回归测试', units).map((r) => r.unit.name)).toEqual([
    main.name,
    qa.name,
    perf.name
  ])
  expect(recommendTeams('聊天', units)).toHaveLength(0)
  expect(recommendTeams('优化 PyPTO 耗时，不用测试', units).map((r) => r.unit)).not.toContain(qa)
  expect(recommendTeams('profile output', units)).toHaveLength(0)
  expect(recommendTeams('审查 PR', units)[0].unit).toBe(units[3])
})
it('rejects stale, self, duplicates, unapproved and foreign members', () => {
  expect(resolve().map((p) => p.botId)).toEqual(['bot1', 'bot2'])
  for (const ids of [[main.id!], [qa.id!, qa.id!], [randomUUID()]]) {
    expect(() => resolvePartners(base, lib, { ...req, ids }, bots, 'repo')).toThrow()
  }
  expect(() => resolvePartners(base, lib, { ...req, version: 2 }, bots, 'repo')).toThrow()
  expect(() => resolvePartners(base, lib, req, bots, 'other')).toThrow()
  expect(() =>
    resolvePartners(
      base,
      lib,
      req,
      bots.map((b) => ({ ...b, paused: true })),
      'repo'
    )
  ).toThrow()
  expect(() => resolvePartners({ ...base, seats: [] }, lib, req, bots, 'repo')).toThrow()
  expect(() => commandTeam(base, { op: 'say', text: 'x', invite: req }, randomUUID)).toThrow()
})
const step = {
  title: '主组分析',
  member: 2,
  after: [],
  detail: '分析',
  topic: '测试',
  review: false
}
function plan(steps: unknown[]) {
  const team = commandTeam(base, { op: 'say', text: '优化', invite: req }, randomUUID, resolve())
  const brief = team.tasks![0]
  expect(leadPrompt(team, brief)).toContain(perf.name)
  return ProjectTeam.parse(
    transitionTeam(
      team,
      { ...brief, status: 'done' },
      JSON.stringify({ reply: '拟定方案', steps }),
      randomUUID
    )
  )
}
it('preserves the primary gate and returns only reviewed work to the leader, including rework', () => {
  let team = plan([step, { ...step, member: 4, after: [1], review: true }])
  const next = () => readyTask(team.tasks!, team.parallelism)
  const finish = (t: TeamTask, status: TeamTask['status'] = 'done') => {
    team = ProjectTeam.parse(
      transitionTeam(team, { ...t, status, result: '证据' }, '证据', randomUUID)
    )
  }
  expect(next()).toBeUndefined()
  expect(runTasks(team).filter((t) => t.directive?.partner)).toHaveLength(2)
  team = commandTeam(team, { op: 'control', command: 'start' }, randomUUID)
  finish(next()!)
  const guest = next()!
  expect(supportsUnit(guest, perf.id)).toBe(true)
  expect(taskSeat(team, guest.botId, guest.id)).toMatchObject({
    access: 'review',
    approval: 'ask',
    role: '专家1'
  })
  expect(taskSeat(team, guest.botId, 2).access).toBe('work')
  finish(guest, 'verify')
  const fallback = next()!
  expect(fallback.directive?.partner?.unitId).toBe(qa.id)
  finish(fallback)
  expect(next()).toBeUndefined()
  team = commandTeam(
    team,
    { op: 'review', task: guest.id, version: 1, decision: 'redo', reason: '补证据' },
    randomUUID
  )
  const redo = next()!
  expect(redo.directive?.partner?.unitId).toBe(perf.id)
  finish(redo, 'verify')
  team = commandTeam(
    team,
    { op: 'review', task: redo.id, version: 2, decision: 'approve', reason: '' },
    randomUUID
  )
  const report = next()!
  expect(report.directive?.kind).toBe('report')
  expect(report.dependsOn).toContain(redo.id)
  expect(report.dependsOn).not.toContain(guest.id)
  expect(leadPrompt(team, report)).toContain('协作组')
  finish(report)
  expect(team.office?.active).toBeUndefined()
  expect(team.office?.events.some((e) => e.who.includes(qa.name))).toBe(true)
})
it('never dispatches a discussion or unknown planner slot', () => {
  for (const steps of [[], [{ ...step, member: 6 }]]) {
    const t = plan(steps)
    expect(t.office?.active).toBeUndefined()
    expect(t.tasks).toHaveLength(1)
  }
})
it('serializes overlapping members and respects pause and cancellation', () => {
  let team = plan([step, { ...step, member: 4 }])
  team = commandTeam(team, { op: 'control', command: 'start' }, randomUUID)
  const first = readyTask(team.tasks!, 3)!
  team = transitionTeam(team, { ...first, status: 'running' }, '', randomUUID)
  expect(readyTask(team.tasks!, 3)).toBeUndefined()
  team = commandTeam(team, { op: 'control', command: 'pause' }, randomUUID)
  expect(team.tasks?.filter((t) => t.status === 'waiting').every((t) => t.paused)).toBe(true)
})
