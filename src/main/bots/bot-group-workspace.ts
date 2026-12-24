import { getRepoIdFromWorktreeId } from '../../shared/worktree/id'
import { stat } from 'node:fs/promises'
import { LOCAL_EXECUTION_HOST_ID } from '../../shared/execution-host/execution-host'
import type { BotGroup } from '../../shared/bots/bot-group'
import { isLocalBotHomeDirectory } from '../workspaces/cleanup/chat-history/deleted-bot-home-paths'
import type { BotGroupRuntime } from './bot-group-runtime'

type TeamWorkspace = NonNullable<BotGroup['teamWorkspace']>

export async function resolveTeamWorkspace(
  groups: BotGroupRuntime,
  id: string,
  expected?: TeamWorkspace
): Promise<TeamWorkspace> {
  return resolveBotWorkspace(groups.runtime, id, expected)
}

export async function resolveBotWorkspace(
  runtime: BotGroupRuntime['runtime'],
  id: string,
  expected?: TeamWorkspace
): Promise<TeamWorkspace> {
  const { worktree, executionHostId } = await runtime.resolveRuntimeFileTarget(`id:${id}`)
  const path = worktree.taskFolderRoot ?? worktree.path
  if (
    executionHostId !== LOCAL_EXECUTION_HOST_ID ||
    worktree.id !== id ||
    !worktree.repoId ||
    worktree.repoId !== getRepoIdFromWorktreeId(id) ||
    isLocalBotHomeDirectory(path) ||
    (expected && expected.path !== path) ||
    (expected?.instanceId && expected.instanceId !== worktree.instanceId) ||
    !(await stat(path)).isDirectory()
  ) {
    throw new Error('Agent Team workspace unavailable or replaced. Reopen it from the project.')
  }
  return { id, path, ...(worktree.instanceId ? { instanceId: worktree.instanceId } : {}) }
}
