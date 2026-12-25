import { it, expect } from 'vitest'
import type { Bot } from '../../shared/bot-types'
import { teamProjectOptions } from '../../shared/bots/team-origins'
import { resolveTeamMember } from './resolve-team-member'
function bot(id: string, teamRepoId?: string, teamParentId?: string): Bot {
  return { id, teamRepoId, teamParentId, hostId: 'local', agent: 'codex', name: 'same' } as Bot
}
it('selects only this host and project and preserves distinct specializations across copies', () => {
  const parent = bot('global')
  const other = bot('other', 'b', 'global')
  const copy = bot('copy', 'a', 'other')
  const direct = bot('direct', 'a', 'global')
  const foreign = { ...bot('remote', 'a', 'global'), hostId: 'runtime:remote' as const }
  const unmatched = bot('second')
  const { members, available, origin } = teamProjectOptions(
    [parent, other, copy, direct, foreign, unmatched],
    'local',
    'a'
  )
  expect(members.map((b) => b.id)).toEqual(['copy', 'direct'])
  expect(available.map((b) => b.id)).toEqual(['second'])
  expect(origin(copy)).toBe(parent)
  expect(origin(foreign)).toBeUndefined()
  expect(origin(bot('missing', 'a', 'gone'))).toBeUndefined()
})
it('serializes concurrent room creation by role and refuses ambiguous reuse', async () => {
  const bots = [bot('parent'), bot('unrelated', 'p'), bot('other', 'q', 'parent')]
  const resolve = () =>
    resolveTeamMember(
      bots,
      'p',
      'parent',
      () => bots,
      async () => {
        const child = bot('new', 'p', 'parent')
        await Promise.resolve()
        bots.push(child)
        return child
      }
    )
  expect((await Promise.all([resolve(), resolve()])).map((row) => row.id)).toEqual(['new', 'new'])
  expect(bots).toHaveLength(4)
  bots.push(bot('alternative', 'p', 'parent'))
  await expect(resolve()).rejects.toThrow('多个项目 Bot')
})
