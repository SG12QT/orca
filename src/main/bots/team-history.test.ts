import { readStudioMember } from './team-studio'
import { it, expect } from 'vitest'
import type { BotGroup } from '../../shared/bots/bot-group'
import SyncDatabase from '../sqlite/sync-database'
import { BotGroupStore } from './bot-group-store'
it('commits attempts with the board, isolates rooms and retains old outcomes after a retry and clear', () => {
  const db = new SyncDatabase(':memory:')
  try {
    const store = new BotGroupStore(db)
    const group: BotGroup = {
      id: 'room-1',
      name: 'Release',
      hostId: 'local',
      revision: 1,
      folder: '/work/release',
      folderWorkspaceId: 'folder:release',
      createdAt: 0,
      members: [{ botId: 'bot-0', sessionId: 'bot-group-member-scout' }],
      replyMode: { kind: 'all' },
      teamWorkspace: { id: 'repo::/test', path: '/test' }
    }
    const put = (revision: number, attempt: number, result: string) =>
      store.put({
        ...group,
        revision,
        team: {
          mode: 'execution',
          seats: [],
          tasks: [
            {
              id: 1,
              title: 'test',
              detail: '',
              dependsOn: [],
              botId: 'bot-0',
              attempt,
              status: attempt === 1 ? 'failed' : 'done',
              result
            }
          ]
        }
      })
    put(1, 1, 'failure')
    expect(() =>
      store.transaction(() => {
        put(2, 2, 'discard')
        throw new Error('rollback')
      })
    ).toThrow('rollback')
    put(2, 2, 'pass')
    store.put({ ...group, revision: 3, team: { mode: 'execution', seats: [], tasks: [] } })
    const reopened = new BotGroupStore(db)
    expect(reopened.readTeamHistory('room-2').events).toEqual([])
    expect(
      reopened
        .readTeamHistory(group.id)
        .events.filter((e) => e.task)
        .map((e) => [e.attempt, e.result])
    ).toEqual([
      [2, 'pass'],
      [1, 'failure']
    ])
  } finally {
    db.close()
  }
})
it('recovers a directed request on reopen and removes it from live activity exactly once on reply', () => {
  const db = new SyncDatabase(':memory:')
  try {
    const store = new BotGroupStore(db)
    const sessionId = 'bot-group-member-scout'
    store.put({
      id: 'room',
      name: 'Team',
      hostId: 'local',
      revision: 1,
      folder: '/tmp/test',
      folderWorkspaceId: 'test',
      createdAt: 1,
      members: [{ botId: 'to', sessionId }],
      replyMode: { kind: 'all' },
      teamWorkspace: { id: 'repo::/work', path: '/work' }
    })
    const msg = store.append({
      id: 'msg',
      groupId: 'room',
      author: { kind: 'bot', id: 'from', name: 'Owner' },
      requester: { id: 'from', name: 'Owner' },
      text: 'private content',
      createdAt: 12,
      turns: [
        {
          operationId: 'op',
          botId: 'to',
          botName: 'Scout',
          avatar: null,
          agent: 'codex',
          sessionId
        }
      ]
    })
    const next = new BotGroupStore(db)
    expect(next.readTeamOpen()).toMatchObject([
      { operation: 'op', senderId: 'from', botId: 'to', link: 'ask' }
    ])
    const finished = { ...msg, turns: msg.turns.map((t) => ({ ...t, reply: 'done' })) }
    next.update(finished)
    next.update(finished)
    expect(next.readTeamOpen()).toEqual([])
    const events = next.readTeamHistory('room').events
    expect(events.map((e) => e.kind)).toEqual(['reply', 'dispatch'])
    expect(JSON.stringify(events)).not.toContain('private content')
    expect(readStudioMember(next, 'room', 'to').turns).toMatchObject([
      { sender: 'Owner', body: 'private content', answer: 'done' }
    ])
    expect(() => readStudioMember(next, 'room', 'from')).toThrow('该成员不在此项目团队中')
    expect(() => readStudioMember(next, 'other-room', 'to')).toThrow()
  } finally {
    db.close()
  }
})
