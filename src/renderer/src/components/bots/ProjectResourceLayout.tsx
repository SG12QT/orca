import type { ReactNode } from 'react'
import { ArrowLeft, BookOpen } from 'lucide-react'
import { RailPage } from '@/components/rail-page/RailPage'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { useBotHostLabel } from './use-bot-host-label'
import type { TeamTarget } from './ProjectTeamMenu'

type Props = {
  target: TeamTarget
  title: string
  onBack?: () => void
  busy?: boolean
  actions?: ReactNode
  sidebar?: ReactNode
  footer?: ReactNode
  error?: string
  children: ReactNode
}

export function ProjectResourceLayout({
  target,
  title,
  onBack,
  busy,
  actions,
  sidebar,
  footer,
  error,
  children
}: Props) {
  const t = useTranslate()
  const host = useBotHostLabel(target.hostId)
  const project = target.path.split(/[\\/]/).findLast(Boolean) ?? target.path
  return (
    <RailPage
      as="main"
      data-project-resources=""
      data-rail-page-focus-target=""
      tabIndex={-1}
      aria-label={title}
      className="outline-none"
    >
      <header className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b bg-worktree-sidebar px-4 py-2">
        <div className="flex min-w-0 flex-[1_1_16rem] items-center gap-2">
          {onBack && (
            <Button
              variant="ghost"
              size="icon-xs"
              disabled={busy}
              aria-label={t('projectTeam.backProject', 'Back to project')}
              onClick={onBack}
            >
              <ArrowLeft className="size-4" />
            </Button>
          )}
          <BookOpen className="size-4 shrink-0 text-muted-foreground" />
          <h1 className="shrink-0 text-sm font-semibold">{title}</h1>
          <span
            className="min-w-0 truncate border-l pl-3 text-xs text-muted-foreground"
            title={target.path}
          >
            {host && `${host} / `}
            {project}
          </span>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      {error && (
        <p role="alert" className="break-words border-b px-4 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="@container flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
        <div className="flex min-h-0 flex-1 flex-col @[640px]:flex-row">
          {sidebar && (
            <aside className="flex max-h-[36%] min-h-0 shrink-0 flex-col overflow-y-auto border-b bg-worktree-sidebar scrollbar-sleek @[640px]:max-h-none @[640px]:w-[clamp(15rem,30%,21rem)] @[640px]:border-r @[640px]:border-b-0">
              {sidebar}
            </aside>
          )}
          <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto px-(--rail-page-gutter) py-5 scrollbar-sleek">
            {children}
          </section>
        </div>
      </div>
      {footer && (
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t px-4 py-2 text-xs text-muted-foreground">
          {footer}
        </footer>
      )}
    </RailPage>
  )
}
