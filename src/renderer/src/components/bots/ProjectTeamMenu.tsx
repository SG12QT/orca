import { createContext, lazy, Suspense, useContext, useState, type ReactNode } from 'react'
import { Users } from 'lucide-react'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import {
  getRepoExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../shared/worktree/types'
import { getRepoMainWorktreeId } from '../../../../shared/worktree/id'

export type TeamTarget = {
  id: string
  path: string
  hostId: ExecutionHostId
  repoId?: string
}

const TeamDialog = lazy(() => import('./ProjectTeamDialog'))
const TeamMenu = createContext<((target: TeamTarget) => void) | null>(null)

// The menu portal closes on selection. Keep the dialog outside its virtualized row.
export function ProjectTeamProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<TeamTarget | null>(null)
  return (
    <TeamMenu.Provider value={setTarget}>
      {children}
      {target && (
        <Suspense fallback={null}>
          <TeamDialog key={target.id} target={target} onClose={() => setTarget(null)} />
        </Suspense>
      )}
    </TeamMenu.Provider>
  )
}

export function ProjectTeamMenuItem({
  repo,
  worktree
}: {
  repo?: Repo | null
  worktree?: Worktree
}) {
  const open = useContext(TeamMenu)
  const t = useTranslate()
  const hostId = worktree?.hostId ?? (repo ? getRepoExecutionHostId(repo) : 'local')
  const id = worktree?.id ?? (repo && getRepoMainWorktreeId(repo))
  const path = worktree?.path ?? repo?.path
  if (!open || !id || !path || hostId.startsWith('ssh:')) {
    return null
  }
  return (
    <DropdownMenuItem
      onSelect={() => open({ id, path, hostId, repoId: worktree ? undefined : repo?.id })}
    >
      <Users className="size-3.5" />
      {t('projectTeam.menu', 'Agent Team discussion…')}
    </DropdownMenuItem>
  )
}
