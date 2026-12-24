import { useContext, useMemo } from 'react'
import { TeamMenu } from '@/components/bots/ProjectTeamMenu'
import { useBotsEnabled } from '@/lib/bot-catalog'
import { getRepoExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import { getRenderRowKey } from './render-row'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type { HostSectionRow } from '../../../../../../shared/sidebar-list/hosts/host-section-rows'
import type { ProjectWindowScope } from '../../../../../../shared/sidebar-list/project-window-scope'
import type { WorktreeGroupBy } from '../../../../../../shared/sidebar-list/row-types'
import { applySidebarWindowMarkers } from '../../../../../../shared/sidebar-list/windows/sidebar-window-markers'
import type { Worktree } from '../../../../../../shared/worktree/types'
import {
  canHidePoppedOut,
  currentWindowKey
} from '@/lib/workspace/ownership/window-ownership-client'
import { useWindowOwnershipIndex } from '@/lib/workspace/ownership/window-ownership-index'
import { getRenderedProjectCollapseKeys } from './project-collapse-all'

export function useMarkedSidebarRows(
  rowModel: {
    readonly sectionRows: HostSectionRow[]
    readonly hostOptions: readonly { readonly id: string; readonly label: string }[]
    readonly effectiveCollapsedGroups: ReadonlySet<string>
  },
  args: {
    readonly visibleWorktrees: readonly Worktree[]
    readonly groupBy: WorktreeGroupBy
    readonly repoMap: ReadonlyMap<string, Repo>
    readonly repos: readonly Repo[]
    readonly hasFilters: boolean
    readonly hidePoppedOut?: boolean
    readonly projectWindowScope?: ProjectWindowScope | null
  }
): { readonly markedSectionRows: HostSectionRow[]; readonly projectCollapseKeys: string[] } {
  const {
    visibleWorktrees,
    groupBy,
    repoMap,
    repos,
    hasFilters,
    hidePoppedOut,
    projectWindowScope
  } = args
  const ownershipIndex = useWindowOwnershipIndex()
  const thisWindowKey = currentWindowKey()
  const hostLabelById = useMemo(
    () => new Map(rowModel.hostOptions.map((host) => [host.id, host.label])),
    [rowModel.hostOptions]
  )
  const effectiveHidePoppedOut =
    hidePoppedOut === true &&
    canHidePoppedOut({ effectiveWindowKey: thisWindowKey, projectScope: projectWindowScope })
  const windowRows = useMemo(
    () =>
      projectWindowScope
        ? rowModel.sectionRows
        : applySidebarWindowMarkers({
            rows: rowModel.sectionRows,
            visibleWorktrees,
            groupBy,
            thisWindowKey,
            ownership: ownershipIndex,
            repoMap,
            repos,
            hostLabelById,
            collapsedGroups: rowModel.effectiveCollapsedGroups,
            hasFilters,
            hidePoppedOut: effectiveHidePoppedOut
          }),
    [
      projectWindowScope,
      rowModel.sectionRows,
      rowModel.effectiveCollapsedGroups,
      visibleWorktrees,
      groupBy,
      thisWindowKey,
      ownershipIndex,
      repoMap,
      repos,
      hostLabelById,
      hasFilters,
      effectiveHidePoppedOut
    ]
  )
  const teamMenu = useContext(TeamMenu)
  const botsEnabled = useBotsEnabled()
  const markedSectionRows = useMemo(() => {
    if (!botsEnabled || !teamMenu || groupBy !== 'repo') {
      return windowRows
    }
    const result: HostSectionRow[] = []
    for (const row of windowRows) {
      result.push(row)
      if (
        row.type === 'header' &&
        row.repo &&
        !rowModel.effectiveCollapsedGroups.has(row.collapseKey ?? row.key) &&
        !getRepoExecutionHostId(row.repo).startsWith('ssh:')
      ) {
        result.push({ type: 'project-team', key: `team:${getRenderRowKey(row)}`, repo: row.repo })
      }
    }
    return result
  }, [botsEnabled, teamMenu, groupBy, windowRows, rowModel.effectiveCollapsedGroups])
  const projectCollapseKeys = useMemo(
    () =>
      projectWindowScope || groupBy !== 'repo'
        ? []
        : getRenderedProjectCollapseKeys(markedSectionRows),
    [groupBy, markedSectionRows, projectWindowScope]
  )
  return { markedSectionRows, projectCollapseKeys }
}
