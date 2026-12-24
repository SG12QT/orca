import { it, expect } from 'vitest'
import Database from '../sqlite/sync-database'
import { BotGroupStore } from './bot-group-store'
import { canJoinTeam } from '../../shared/bots/team-scope'

it('keeps reused bot notes and skills separate from the team and other repositories across store opens', () => {
  const db = new Database(':memory:')
  try {
    const store = new BotGroupStore(db)
    const draft = { revision: 0, memory: 'private', skills: ['.agents/skills/example/SKILL.md'] }
    store.saveTeamContext('first', 'same-bot', draft)
    const reopened = new BotGroupStore(db)
    const empty = { revision: 0, memory: '', skills: [] }
    expect(reopened.readTeamContext('first', 'same-bot')).toEqual({ ...draft, revision: 1 })
    expect(reopened.readTeamContext('first', '')).toEqual(empty)
    expect(reopened.readTeamContext('first', 'other')).toEqual(empty)
    expect(reopened.readTeamContext('second', 'same-bot')).toEqual(empty)
    expect(() => reopened.saveTeamContext('first', 'same-bot', empty)).toThrow()
    reopened.saveTeamContext('first', 'same-bot', { ...empty, revision: 1 })
    expect(() => store.saveTeamContext('first', 'same-bot', { ...draft, revision: 1 })).toThrow()
    expect(store.readTeamContext('first', 'same-bot')).toEqual({ ...empty, revision: 2 })
  } finally {
    db.close()
  }
})

it('restricts a project member by repository identity, even for identical checkout paths', () => {
  const bot = { teamRepoId: 'a' }
  expect(canJoinTeam(bot, 'a::/main')).toBe(true)
  expect(canJoinTeam(bot, 'a::/feature')).toBe(true)
  expect(canJoinTeam(bot, 'b::/main')).toBe(false)
  expect(canJoinTeam(bot)).toBe(false)
  expect(canJoinTeam({}, 'b::/main')).toBe(true)
})
