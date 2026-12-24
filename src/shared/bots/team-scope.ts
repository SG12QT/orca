import { getRepoIdFromWorktreeId } from '../worktree/id'

export function canJoinTeam(bot: { teamRepoId?: string }, workspaceId?: string): boolean {
  return (
    bot.teamRepoId === undefined ||
    (!!workspaceId && getRepoIdFromWorktreeId(workspaceId) === bot.teamRepoId)
  )
}
