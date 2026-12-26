import { BriefcaseBusiness, ListChecks } from 'lucide-react'
import { openPm } from './ProjectTeamMenu'
import { attention } from './PmRunView'
import { supportsUnit } from '../../../../shared/bots/team-routing'
import { useTranslate } from '@/i18n/use-translate'
import { useState } from 'react'
import { ChevronRight, FolderMinus, Network, UsersRound, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { openResourceCenter } from '@/components/app-rail/open-resource-center'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useBots } from '@/lib/bot-catalog'
import { useBotGroups } from '@/lib/bot-group-list'
import { keyOf, useDirectory } from './organization-data'
import { useBotHostLabels } from './use-bot-host-label'
import { StudioAvatar } from './StudioDesk'

export function OrganizationSidebar({
  expanded,
  toggle
}: {
  expanded: boolean
  toggle: () => void
}) {
  const dirs = useDirectory()
  const staff = useBots(true, 'roster').filter((b) => !b.teamRepoId && !b.projectId)
  const groups = useBotGroups(true)
  const labels = useBotHostLabels(dirs.map((d) => d.hostId))
  const units = dirs.flatMap((d) => (d.library?.units ?? []).map((u) => ({ host: d.hostId, u })))
  const [folded, fold] = useState(true)
  const target = useAppStoreKey('resourceCenterRequest', (r) => r?.organization)
  const visible = useAppStoreKey('activeView', (v) => v === 'resourceCenter')
  const open = (host = '', id = '') => openResourceCenter(false, false, false, [host, id])
  return (
    <div data-organization className="mx-1 shrink-0 space-y-1 pb-1">
      <Button
        data-pm-global
        variant="ghost"
        size="xs"
        className="h-8 w-full justify-start pl-5"
        onClick={() => openPm()}
      >
        <BriefcaseBusiness />
        项目经理
      </Button>
      <Button
        variant="ghost"
        size="xs"
        className="h-7 w-full justify-start pl-5"
        onClick={() => openPm({ id: '', hostId: 'local', path: '', pm: 'todo' })}
      >
        <ListChecks />
        待处理 {groups.filter((g) => g.team && attention(g.team)).length || null}
      </Button>
      <div className="flex items-center">
        <Button
          variant="ghost"
          size="xs"
          className="h-7 flex-1 justify-start"
          aria-expanded={!folded}
          onClick={() => fold(!folded)}
        >
          <ChevronRight className={folded ? '' : 'rotate-90'} />
          <UsersRound />
          研发团队 <span className="text-muted-foreground">{units.length}</span>
        </Button>
        <Button
          data-org-home
          size="icon-xs"
          variant="ghost"
          title="组织管理"
          aria-label="组织管理"
          onClick={() => open()}
        >
          <Network />
        </Button>
        <Button
          size="icon-xs"
          variant="ghost"
          title="新建研发组"
          aria-label="新建研发组"
          onClick={() => open('', 'new')}
        >
          <Plus />
        </Button>
      </div>
      {!folded &&
        units.map(({ u, host }) => {
          const leader = staff.find((b) => b.hostId === host && b.id === u.leader)
          const rooms = groups.filter(
            (g) =>
              g.hostId === host &&
              u.id &&
              (g.team?.office?.unitId === u.id || g.team?.tasks?.some((t) => supportsUnit(t, u.id)))
          )
          const running = rooms
            .flatMap((g) =>
              (g.team?.tasks ?? []).filter(
                (t) => g.team?.office?.unitId === u.id || supportsUnit(t, u.id)
              )
            )
            .filter((t) => t.status === 'running' && !t.superseded)
          return (
            <Button
              key={host + keyOf(u)}
              data-organization-team={u.name}
              variant={
                visible && target?.[0] === host && target[1] === keyOf(u) ? 'secondary' : 'ghost'
              }
              className="h-auto w-full justify-start gap-2 px-2 py-1.5 text-left"
              onClick={() => open(host, keyOf(u))}
            >
              <StudioAvatar actor={leader ?? { id: u.leader, name: u.name }} small />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{u.name}</span>
                <span className="block truncate text-xs font-normal text-muted-foreground">
                  {host === 'local' ? '本机' : (labels.get(host) ?? '远端')} · {u.positions.length}{' '}
                  人 · {running.length ? `${running.length} 项执行中` : '空闲'}
                </span>
              </span>
            </Button>
          )
        })}
      {!folded && !units.length && (
        <Button
          size="xs"
          variant="ghost"
          className="ml-5 text-muted-foreground"
          onClick={() => open()}
        >
          管理研发团队
        </Button>
      )}
      <Button
        variant="ghost"
        size="xs"
        className="h-7 w-full justify-start"
        aria-expanded={expanded}
        data-employees
        onClick={toggle}
      >
        <ChevronRight className={expanded ? 'rotate-90' : ''} />
        智能体员工 <span className="text-muted-foreground">{staff.length}</span>
      </Button>
    </div>
  )
}

export function NoFolderTarget() {
  const t = useTranslate()
  return (
    <div
      data-bot-no-folder=""
      className="sticky bottom-0 z-10 flex h-8 shrink-0 items-center justify-center gap-2 rounded-md border border-dashed border-worktree-sidebar-border bg-worktree-sidebar text-sm text-worktree-sidebar-foreground"
    >
      <FolderMinus className="size-4" />
      {t('bots.folders.none', 'No folder')}
    </div>
  )
}
