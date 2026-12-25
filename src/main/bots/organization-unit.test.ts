import { describe, it, expect } from 'vitest'
import { projectUnit, scopedProfile } from './organization-unit'
import type { Unit } from '../../shared/bots/leader-schema'
const unit: Unit = {
  id: 'e211d04f-004b-4ba3-9dab-d7ba50a30ff3',
  name: 'AscendC',
  area: 'UT',
  leader: 'one',
  positions: [
    { botId: 'two', role: '开发', executor: true, memory: '验证边界' },
    { botId: 'one', role: '负责人', executor: true, memory: '只读规划' }
  ],
  memory: '查证据',
  skills: [{ name: '评估', text: '核对约束' }]
}
const ref = { id: unit.id!, version: 2, execute: false }
const catalog = { version: 2, units: [unit] }
const staff = ['one', 'two'].map((teamParentId) => ({
  id: `derived-${teamParentId}`,
  agent: 'codex' as const,
  teamParentId,
  teamRepoId: 'a'
}))
describe('project unit isolation', () => {
  it('resolves by parent identity and refuses stale, duplicated or foreign staff', () => {
    const team = projectUnit(catalog, ref, staff, 'a')
    expect(team.office?.leader).toBe('derived-one')
    expect(team.seats.every((s) => s.access === 'review')).toBe(true)
    expect(
      projectUnit(catalog, { ...ref, execute: true }, staff, 'a').seats.map((s) => s.access)
    ).toEqual(['work', 'review'])
    expect(() => projectUnit(catalog, { ...ref, version: 0 }, staff, 'a')).toThrow()
    expect(() => projectUnit(catalog, ref, staff, 'b')).toThrow()
    expect(() => projectUnit(catalog, ref, [staff[0], staff[0]], 'a')).toThrow()
  })
  it('does not leak team-member memory across seats or project boundaries', () => {
    expect(scopedProfile(unit, staff[0], 'b')).toBeUndefined()
    expect(scopedProfile(unit, { ...staff[0], teamParentId: 'outsider' }, 'a')).toBeUndefined()
    expect(scopedProfile(unit, staff[1], 'a')).toEqual({
      area: 'UT',
      name: 'AscendC',
      role: '开发',
      duty: undefined,
      memberMemory: '验证边界',
      teamMemory: '查证据',
      skills: unit.skills
    })
  })
})
