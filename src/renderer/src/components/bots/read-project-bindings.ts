import type { ProjectBindings } from '../../../../shared/bots/project-resources'
import { UNREACHED_RUNTIME_HOST_CODES } from '../../../../shared/remote-runtime/host-status/runtime-host-status'
import { callBotRpc } from '@/lib/bot-hosts'
import { RuntimeRpcCallError } from '@/runtime/rpc/calls/runtime-rpc-result'
import type { TeamTarget } from './ProjectTeamMenu'

// The first read can join a shorter status probe while SSH starts. Never replay a write.
export async function readProjectBindings(target: TeamTarget, signal: AbortSignal) {
  const read = () =>
    callBotRpc<ProjectBindings>(
      target,
      'bots.project.resources',
      { action: 'read', workspaceId: target.id },
      { wake: true, personAsked: true, timeoutMs: 75_000, signal }
    )
  try {
    return await read()
  } catch (error) {
    if (
      target.hostId === 'local' ||
      signal.aborted ||
      !(error instanceof RuntimeRpcCallError) ||
      !UNREACHED_RUNTIME_HOST_CODES.has(error.code)
    ) {
      throw error
    }
    await new Promise<void>((resolve) => window.setTimeout(resolve, 1500))
    signal.throwIfAborted()
    return read()
  }
}
