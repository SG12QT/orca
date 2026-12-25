import { useState } from 'react'
import {
  MessageCircle,
  Activity,
  Files,
  UsersRound,
  Ellipsis,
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
  | 'leader'
  | 'activity'
  | 'artifacts'
  | 'unit'
  | 'chat'
  | 'roles'
  | 'context'
  | 'board'
  | 'history'
  | 'usage'
  | 'flow'
  | 'graph'
export function TeamPageNav({
  bound,
  execution,
  page,
  navigate
}: {
  bound: boolean
  execution: boolean
  page: TeamPage
  navigate: (p: TeamPage) => void
}) {
  const t = useTranslate()
  const [extra, show] = useState(false)
  const tabs = [
    ['leader', MessageCircle, '负责人对话'],
    ['activity', Activity, '协作动态'],
    ['artifacts', Files, '交付产物'],
    ['unit', UsersRound, '团队配置'],
    ['chat', MessagesSquare, '群聊'],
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
      {tabs
        .filter(([key], i) => (!bound || key !== 'roles') && (extra || i < 5 || page === key))
        .map(([key, Icon, label]) => (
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
      <Button size="xs" variant="ghost" aria-expanded={extra} onClick={() => show(!extra)}>
        <Ellipsis />
        {extra ? '收起' : '更多'}
      </Button>
    </nav>
  )
}
