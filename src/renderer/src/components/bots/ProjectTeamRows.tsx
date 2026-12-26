import { useContext, useState } from 'react'
import {
  BookOpen,
  ChevronRight,
  MessagesSquare,
  Plus,
  History,
  CopyPlus,
  UsersRound,
  Users,
  Bot as BotIcon
} from 'lucide-react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { Button } from '@/components/ui/button'
import { useBots, useBotsEnabled, openBotHomeTab } from '@/lib/bot-catalog'
import { useBotGroups } from '@/lib/bot-group-list'
import { useTranslate } from '@/i18n/use-translate'
import { getRepoExecutionHostId } from '../../../../shared/execution-host/execution-host'
import { getRepoIdFromWorktreeId, getRepoMainWorktreeId } from '../../../../shared/worktree/id'
import type { Repo } from '../../../../shared/repository/repo-types'
import { TeamMenu } from './ProjectTeamMenu'
import { openCreatedBotGroup } from './bot-create-open'
import { toast } from 'sonner'
import { botErrorText } from './bot-presentation'

export function ProjectTeamRows({ repo }: { repo: Repo }) {
  const open = useContext(TeamMenu)
  const enabled = useBotsEnabled()
  const hostId = getRepoExecutionHostId(repo)
  const viewing = useAppStoreKey('activeView', (view) => view === 'projectResources')
  const matches = useAppStoreKey(
    'projectResourceTarget',
    (item) =>
      !!item?.id &&
      !item.pm &&
      item.hostId === hostId &&
      getRepoIdFromWorktreeId(item.id) === repo.id
  )
  const active = viewing && matches
  const id = getRepoMainWorktreeId(repo)
  const target = { id, path: repo.path, hostId, repoId: repo.id }
  const rooms = useBotGroups(enabled).filter(
    (g) =>
      !g.team?.pm &&
      g.hostId === hostId &&
      g.teamWorkspace &&
      getRepoIdFromWorktreeId(g.teamWorkspace.id) === repo.id
  )
  const bots = useBots(enabled, 'roster').filter(
    (bot) => bot.hostId === hostId && bot.teamRepoId === repo.id
  )
  const [folded, setFolded] = useState<boolean>()
  const [members, setMembers] = useState(false)
  const t = useTranslate()
  if (!enabled || !open) {
    return null
  }
  const isFolded = folded ?? (!rooms.length && !bots.length)
  const newRoom = t('projectTeam.menu', 'Agent Team discussion…')
  const newBot = t('projectTeam.derive', 'Derive project bot')
  const resources = t('projectTeam.resources', 'Project resources')
  return (
    <div
      className="ml-5 mr-1 border-l border-border/60 pb-1 pl-1 text-xs"
      data-project-team={repo.id}
    >
      <Button
        variant="ghost"
        size="xs"
        data-pm-entry
        className="h-7 w-full justify-start pl-6"
        onClick={() => open({ ...target, view: 'resources', pm: 'chat' })}
      >
        <MessagesSquare className="size-3.5" />
        项目对话
      </Button>
      <Button
        size="xs"
        variant="ghost"
        className="h-7 w-full justify-start pl-6"
        onClick={() => open({ ...target, view: 'resources', pm: 'work' })}
      >
        <History className="size-3.5" />
        工作记录
      </Button>
      <div className="flex items-center gap-0.5">
        <Button
          variant="ghost"
          size="xs"
          className="h-7 min-w-0 flex-1 justify-start"
          aria-expanded={!isFolded}
          onClick={() => setFolded(!isFolded)}
        >
          <ChevronRight className={isFolded ? 'size-3' : 'size-3 rotate-90'} />
          <Users className="size-3.5" />
          <span className="truncate">Agent Team</span>
          {rooms.length || null}
        </Button>
        <Button
          variant={active ? 'secondary' : 'ghost'}
          size="icon-xs"
          aria-current={active ? 'page' : undefined}
          aria-label={resources}
          title={resources}
          onClick={() => open({ ...target, view: 'resources' })}
        >
          <BookOpen className="size-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={newRoom}
          title={newRoom}
          onClick={() => open(target)}
        >
          <Plus className="size-3.5" />
        </Button>
        <Button
          size="icon-xs"
          variant={members ? 'secondary' : 'ghost'}
          aria-expanded={members && !isFolded}
          aria-label="管理项目成员"
          title="管理项目成员"
          onClick={() => {
            setMembers(isFolded || !members)
            setFolded(false)
          }}
        >
          <UsersRound className="size-3.5" />
        </Button>
      </div>
      {!isFolded && (
        <div className="pl-2">
          <Button
            data-hall-entry
            size="xs"
            variant="ghost"
            className="h-7 w-full justify-start pl-6"
            onClick={() => open({ ...target, view: 'resources', hall: true })}
          >
            项目需求大厅
          </Button>
          {rooms.map((room) => {
            const nested = room.teamWorkspace?.id !== id
            const running = room.team?.tasks?.some((task) => task.status === 'running')
            return (
              <Button
                key={room.id}
                size="xs"
                variant="ghost"
                className="flex h-7 w-full justify-start"
                title={`${room.name} · ${room.teamWorkspace?.path}`}
                onClick={() => openCreatedBotGroup(room)}
              >
                <MessagesSquare className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate">{room.name}</span>
                {nested && (
                  <span className="ml-auto max-w-24 truncate text-muted-foreground">
                    {room.teamWorkspace?.path.split(/[\\/]/).at(-1)}
                  </span>
                )}
                {running && (
                  <span className="text-muted-foreground">
                    {t('projectTeam.inProgress', 'Running')}
                  </span>
                )}
              </Button>
            )
          })}
          {members && (
            <div className="flex items-center">
              <span className="ml-2 flex-1 text-xs text-muted-foreground">
                项目成员 · {bots.length}
              </span>{' '}
              <Button
                size="xs"
                variant="ghost"
                className="size-6"
                title={newBot}
                aria-label={newBot}
                onClick={() => open({ ...target, view: 'derive' })}
              >
                <Plus className="size-3.5" />
              </Button>
            </div>
          )}
          {members &&
            bots.map((bot) => (
              <div key={bot.id} className="flex items-center">
                <Button
                  size="xs"
                  variant="ghost"
                  className="flex h-7 min-w-0 flex-1 justify-start"
                  onClick={() =>
                    void openBotHomeTab(bot).catch((e: unknown) => toast.error(botErrorText(e)))
                  }
                >
                  <BotIcon className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{bot.name}</span>
                </Button>
                {bot.teamParentId && (
                  <Button
                    size="xs"
                    variant="ghost"
                    className="size-6 shrink-0"
                    title={t('projectTeam.capTitle', 'Knowledge and versions')}
                    aria-label={t('projectTeam.capTitle', 'Knowledge and versions')}
                    onClick={() => open({ ...target, view: 'resources', sourceBotId: bot.id })}
                  >
                    <History className="size-3.5" />
                  </Button>
                )}
                <Button
                  size="xs"
                  variant="ghost"
                  className="size-6 shrink-0"
                  aria-label={t('projectTeam.reuseNamed', 'Reuse {{name}} in another project', {
                    name: bot.name
                  })}
                  title={t('projectTeam.reuseTo', 'Reuse in another project')}
                  onClick={() => open({ ...target, view: 'reuse', sourceBotId: bot.id })}
                >
                  <CopyPlus className="size-3.5" />
                </Button>
              </div>
            ))}
          <Button
            size="xs"
            variant={active ? 'secondary' : 'ghost'}
            aria-current={active ? 'page' : undefined}
            className="flex h-7 w-full justify-start"
            onClick={() => open({ ...target, view: 'resources' })}
          >
            <BookOpen className="size-3.5" />
            {resources}
          </Button>
        </div>
      )}
    </div>
  )
}
