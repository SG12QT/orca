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
