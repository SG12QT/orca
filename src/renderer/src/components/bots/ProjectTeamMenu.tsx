import {
  createContext,
  lazy,
  useCallback,
  Suspense,
  useContext,
  useState,
  type ReactNode
} from 'react'
import { useAppStore } from '@/store/index'
import { navigateFromRail } from '@/components/app-rail/app-rail-navigation'
import { CLOSE_WORKSPACE_BOARD_EVENT } from '@/components/sidebar/workspace-board/surface/useWorkspaceBoardPanel'
import { CopyPlus, Users } from 'lucide-react'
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
  pm?: 'chat' | 'work' | 'todo' | 'settings'
  hall?: boolean
  id: string
  path: string
  hostId: ExecutionHostId
  repoId?: string
  sourceBotId?: string
  view?: 'resources' | 'derive' | 'reuse'
}

export function openPm(t: TeamTarget = { id: '', path: '', hostId: 'local' }) {
  navigateFromRail(() => {
    const state = useAppStore.getState()
    if (state.activeView === 'settings') {
      state.closeSettingsPage()
    }
    window.dispatchEvent(new Event(CLOSE_WORKSPACE_BOARD_EVENT))
    state.openProjectResources({ ...t, pm: t.pm ?? 'chat' })
  })
}
const TeamDialog = lazy(() => import('./ProjectTeamDialog'))
const Reuse = lazy(() => import('./ReuseProjectBot'))
const Derive = lazy(() => import('./DeriveProjectBot'))
export const TeamMenu = createContext<((target: TeamTarget) => void) | null>(null)

// The menu portal closes on selection. Keep the dialog outside its virtualized row.
export function ProjectTeamProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<TeamTarget | null>(null)
  const open = useCallback((next: TeamTarget) => {
    if (next.view !== 'resources') {
      setTarget(next)
      return
    }
    navigateFromRail(() => {
      const state = useAppStore.getState()
      if (state.activeView === 'settings') {
        state.closeSettingsPage()
      }
      window.dispatchEvent(new Event(CLOSE_WORKSPACE_BOARD_EVENT))
      state.openProjectResources(next)
    })
  }, [])
  const Panel = target?.view === 'reuse' ? Reuse : target?.view === 'derive' ? Derive : TeamDialog
  return (
    <TeamMenu.Provider value={open}>
      {children}
      {target && (
        <Suspense fallback={null}>
          <Panel
            key={`${target.id}:${target.sourceBotId ?? ''}`}
            target={target}
            onClose={() => setTarget(null)}
          />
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
    <>
      <DropdownMenuItem onSelect={() => openPm({ id, path, hostId, repoId: repo?.id })}>
        项目对话
      </DropdownMenuItem>
      <DropdownMenuItem
        onSelect={() => open({ id, path, hostId, repoId: worktree ? undefined : repo?.id })}
      >
        <Users className="size-3.5" />
        {t('projectTeam.menu', 'Agent Team discussion…')}
      </DropdownMenuItem>
      <DropdownMenuItem
        onSelect={() => open({ id, path, hostId, repoId: repo?.id, view: 'resources', hall: true })}
      >
        项目需求大厅
      </DropdownMenuItem>
      <DropdownMenuItem
        onSelect={() => open({ id, path, hostId, repoId: repo?.id, view: 'resources' })}
      >
        {t('projectTeam.resources', 'Project resources')}
      </DropdownMenuItem>
      {repo && !worktree && (
        <>
          <DropdownMenuItem
            onSelect={() => open({ id, path, hostId, repoId: repo.id, view: 'derive' })}
          >
            {t('projectTeam.derive', 'Derive project bot')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => open({ id, path, hostId, repoId: repo.id, view: 'reuse' })}
          >
            <CopyPlus className="size-3.5" />
            {t('projectTeam.reuseFrom', 'Reuse a bot from another project')}
          </DropdownMenuItem>
        </>
      )}
    </>
  )
}
