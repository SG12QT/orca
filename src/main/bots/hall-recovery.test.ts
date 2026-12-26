import { it, expect } from 'vitest'
import { demoHall, demoNext } from '../../shared/bots/hall-demo'
import { transitionHall } from '../../shared/bots/hall-engine'
import { ProjectTeam } from '../../shared/bots/project-team'
import { hallPrompt } from '../../shared/bots/hall-prompt'
import { readHallReply, recoverBid } from './hall-recovery'
import type { BotGroupRuntime } from './bot-group-runtime'
import type { BotGroup } from '../../shared/bots/bot-group'
const messageId = '0e1a8a69-079f-4e52-894f-6cc41c473986'
const message = '技术建议{证据}🌍'.repeat(800)
function saved() {
  let s = demoHall('PyPTO')
  for (let i = 0; i < 12; i++) {
    s = demoNext(s)
  }
  const last = s.tasks[6]
  last.status = 'failed'
  last.messageId = messageId
  last.result = '旧版长度限制'
  const group = { id: 'g', team: s } as BotGroup
  const reply = `说明\n~~~JSON\n${JSON.stringify({ score: '100', message })}\n~~~\nTEAM_DONE`
  const post = {
    sequence: 7,
    groupId: 'g',
    teamTaskId: 7,
    turns: [{ sessionId: 's', botId: last.botId, outcome: 'success', reply }]
  }
  const groups = {
    store: {
      message: () => post,
      get: () => group,
      room: () => ({ members: [{ sessionId: 's' }] })
    }
  } as unknown as BotGroupRuntime
  return { s, group, post, groups }
}
it('replays only the seventh reply, keeps the transcript and elects the formerly blocked group', () => {
  const { group, groups, s } = saved()
  const restored = recoverBid(groups, group, 7)
  expect(restored.tasks.slice(0, 6)).toEqual(s.tasks.slice(0, 6))
  expect(ProjectTeam.parse(restored).hall?.phase).toBe('meeting')
  expect(restored.hall.primary).toBe(s.hall.teams[6].id)
  expect(restored.tasks[6].result!.length).toBeLessThanOrEqual(1600)
  expect(restored.tasks[6].messageId).toBe(messageId)
  expect(readHallReply(groups, 'g', { task: 7, messageId }).text).toBe(message)
  expect(restored.tasks.filter((t) => t.status === 'waiting')).toHaveLength(1)
  expect(() => recoverBid(groups, { ...group, team: restored }, 7)).toThrow()
})
it('rejects foreign messages, failed turns and unauthorized reads', () => {
  const { group, groups, post } = saved()
  expect(() => readHallReply(groups, 'g', { task: 6, messageId })).toThrow()
  post.groupId = 'foreign'
  expect(() => recoverBid(groups, group, 7)).toThrow()
  post.groupId = 'g'
  post.turns[0].outcome = 'cancellation'
  expect(() => recoverBid(groups, group, 7)).toThrow()
})
it('does not bill a retry when local recovery cannot parse an archived reply', () => {
  const { group, groups, post, s } = saved()
  post.turns[0].reply = '{}{}\nTEAM_DONE'
  expect(() => recoverBid(groups, group, 7)).toThrow()
  expect(s.tasks[6].status).toBe('failed')
})
it('retries a malformed bid once then routes around it, including on a revised plan', () => {
  const { s } = saved()
  const retry = transitionHall(s, { ...s.tasks[6], status: 'done' }, 'bad')
  expect(retry.tasks[6]).toMatchObject({ attempt: 2, status: 'waiting' })
  expect(retry.hall.events.at(-1)?.messageId).toBe(messageId)
  const next = transitionHall(
    retry,
    { ...retry.tasks[6], status: 'done', messageId },
    '{"score":130}'
  )
  expect(next.hall.phase).toBe('meeting')
  expect(next.tasks[6].hallStep?.omitted).toBe(true)
  const meeting = next.tasks[7]
  expect(meeting.dependsOn).not.toContain(7)
  expect(hallPrompt(next, meeting)).not.toContain('"team":7,')
  const invalid = transitionHall(
    next,
    { ...meeting, status: 'done' },
    JSON.stringify({
      message: 'x',
      orders: [
        { team: 1, goal: 'x', after: [] },
        { team: 7, goal: 'x', after: [] }
      ]
    })
  )
  expect(invalid.tasks[7].status).toBe('failed')
})
it('never replays a worker or invents a winner with no valid bids', () => {
  const { s } = saved()
  const worker = {
    ...s.tasks[6],
    status: 'done' as const,
    hallStep: { ...s.tasks[6].hallStep!, kind: 'job' as const, write: true }
  }
  const failed = transitionHall(s, worker, 'TEAM_DONE')
  expect(failed.tasks[6].status).toBe('failed')
  for (const t of s.tasks) {
    t.status = 'failed'
    t.hallStep!.omitted = true
    delete t.hallStep!.score
  }
  const next = transitionHall(s, { ...s.tasks[6], status: 'done', attempt: 2 }, 'invalid')
  expect(next.hall.phase).toBe('bidding')
  expect(next.tasks.every((t) => !t.hallStep?.omitted)).toBe(true)
})
