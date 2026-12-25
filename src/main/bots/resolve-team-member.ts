import { runKeyedSerializedOperation } from '../../shared/concurrency/keyed-serialized-operations'
import { teamProjectOptions } from '../../shared/bots/team-origins'
import type { Bot } from '../../shared/bot-types'
import { InvalidArgumentError } from '../runtime/rpc/rpc-argument-errors'

const queues = new WeakMap<object, Map<string, Promise<void>>>()
export function resolveTeamMember(
  owner: object,
  repo: string,
  parentId: string,
  list: () => readonly Bot[],
  create: () => Promise<Bot>
) {
  const queue = queues.get(owner) ?? new Map<string, Promise<void>>()
  queues.set(owner, queue)
  return runKeyedSerializedOperation(queue, JSON.stringify([repo, parentId]), async () => {
    const { members, origin } = teamProjectOptions(list(), 'local', repo)
    const existing = members.filter((bot) => origin(bot)?.id === parentId)
    if (existing.length > 1) {
      throw new InvalidArgumentError('此角色已有多个项目 Bot，请重新打开并选择其中一个')
    }
    return existing[0] ?? (await create())
  })
}
