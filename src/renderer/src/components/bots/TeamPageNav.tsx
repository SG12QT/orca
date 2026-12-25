import {
  Users,
  GitBranch,
  Network,
  MessagesSquare,
  ListChecks,
  BookOpen,
  ClipboardList,
  History,
  ChartColumn
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
export type TeamPage =
  | 'chat'
  | 'roles'
  | 'context'
  | 'board'
  | 'history'
  | 'usage'
  | 'flow'
  | 'graph'
export function TeamPageNav({
  execution,
  page,
  navigate
}: {
  execution: boolean
  page: TeamPage
  navigate: (p: TeamPage) => void
}) {
  const t = useTranslate()
  const tabs = [
    ['chat', MessagesSquare, '讨论'],
    ['roles', Users, t('projectTeam.roles', 'Member roles')],
    ['context', BookOpen, t('projectTeam.context', 'Skills and memory')],
    ['board', ClipboardList, t('projectTeam.board', 'Task board')],
    ['flow', GitBranch, '工作流'],
    ['graph', Network, '协作图'],
    ['history', History, '执行记录'],
    ['usage', ChartColumn, '用量审计']
  ] as const
  return (
    <nav
      aria-label="Agent Team"
      className="flex shrink-0 flex-wrap items-center justify-center gap-1 border-b px-2 py-1 text-xs"
    >
      <span className="mr-2 inline-flex items-center gap-1 text-muted-foreground">
        {execution ? <ListChecks className="size-3" /> : null}
        {execution
          ? t('projectTeam.execution', 'Execution mode')
          : t('projectTeam.discussion', 'Discussion mode')}
      </span>
      {tabs.map(([key, Icon, label]) => (
        <Button
          key={key}
          size="xs"
          data-team-page={key}
          aria-pressed={page === key}
          variant={page === key ? 'secondary' : 'ghost'}
          onClick={() => navigate(key)}
        >
          <Icon />
          {label}
        </Button>
      ))}
    </nav>
  )
}
