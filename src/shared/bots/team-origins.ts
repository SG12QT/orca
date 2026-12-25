import type { Bot } from '../bot-types'

import type { ExecutionHostId } from '../execution-host/execution-host'

type Entry = Pick<
  Bot,
  'id' | 'agent' | 'teamRepoId' | 'teamParentId' | 'projectId' | 'shareViewer'
> & { readonly hostId: ExecutionHostId }

// A bot copied from another project can have several ancestors. Only its role is shared.
export function teamOrigins<T extends Entry>(bots: readonly T[], host: ExecutionHostId) {
  const index = new Map(bots.filter((b) => b.hostId === host).map((b) => [b.id, b]))
  return (member: T): T | undefined => {
    const seen = new Set<string>()
    let current: T | undefined = member
    while (current) {
      if (
        current.hostId !== host ||
        current.shareViewer ||
        current.projectId ||
        current.agent !== member.agent ||
        seen.has(current.id)
      ) {
        return undefined
      }
      if (!current.teamRepoId) {
        return current.teamParentId ? undefined : current
      }
      seen.add(current.id)
      current = current.teamParentId ? index.get(current.teamParentId) : undefined
    }
    return undefined
  }
}

export function teamProjectOptions<T extends Entry>(
  bots: readonly T[],
  host: ExecutionHostId,
  repo: string
) {
  const origin = teamOrigins(bots, host)
  const local = bots.filter((b) => b.hostId === host)
  const members = local.filter((b) => b.teamRepoId === repo)
  const represented = new Set(members.map((b) => origin(b)?.id))
  const available = local.filter((b) => !b.teamRepoId && !represented.has(b.id))
  return { members, available, origin }
}
