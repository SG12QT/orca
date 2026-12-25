import { useTranslate } from '@/i18n/use-translate'
import { useState } from 'react'
import { ClipboardList, Play, Plus, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue
} from '@/components/ui/select'
import { callBotRpc } from '@/lib/bot-hosts'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import { seatFor, type TeamAction, type TeamTask } from '../../../../shared/bots/project-team'
import { matchTeamMember } from '../../../../shared/bots/project-team-match'
import { CollectReport } from './CollectReport'
import { KnowledgeReview } from './KnowledgeReview'
import { botErrorText } from './bot-presentation'

type Props = {
  group: BotGroup
  bots: readonly Bot[]
  threadId?: string
  save: (action: TeamAction) => Promise<boolean>
  saving: boolean
  error: string
  configure: () => void
}
export function ProjectTaskBoard({ group, bots, threadId, save, saving, error, configure }: Props) {
  const t = useTranslate()
  const labels = {
    draft: t('projectTeam.draft', 'Draft'),
    waiting: t('projectTeam.waiting', 'Waiting'),
    running: t('projectTeam.running', 'Running'),
    failed: t('projectTeam.failed', 'Failed'),
    verify: t('projectTeam.verify', 'Needs confirmation'),
    done: t('projectTeam.done', 'Done'),
    cancelled: t('projectTeam.cancelled', 'Cancelled')
  }

  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [title, setTitle] = useState('')
  const [detail, setDetail] = useState('')
  const [choice, setAssignee] = useState('auto')
  const [deps, setDeps] = useState<number[]>([])
  const [stopping, setStopping] = useState(false)
  const [stopError, setStopError] = useState('')
  const team = group.team
  const tasks = team?.tasks ?? []
  const choices = bots.filter((b) => seatFor(team, b.id).access !== 'discussion' && !b.paused)
  const execution = team?.mode === 'execution'
  const done = tasks.filter((t) => t.status === 'done').length
  const busy = saving || stopping
  const assigned = choice === 'auto' ? matchTeamMember(team, choices, title, detail) : undefined
  const assignee = choice === 'auto' ? assigned?.id : choice
  const canCreate = execution && choices.length > 0
  async function create() {
    if (!assignee) {
      return
    }
    if (
      await save({
        kind: 'create',
        draft: { title, detail, botId: assignee, dependsOn: deps, threadId }
      })
    ) {
      setTitle('')
      setDetail('')
      setDeps([])
      setCreating(false)
    }
  }
  async function stop(task: TeamTask) {
    setStopping(true)
    setStopError('')
    try {
      await callBotRpc(group, 'bots.groups.stop', {
        groupId: group.id,
        threadId: task.threadId,
        botId: task.botId,
        taskMessageId: task.messageId
      })
    } catch (e) {
      setStopError(botErrorText(e))
    }
    setStopping(false)
  }
  function card(task: TeamTask) {
    const bot = bots.find((b) => b.id === task.botId)
    const { id, status } = task
    const depsText = task.dependsOn.map((n) => `#${n}`).join(' · ')
    const blocked = task.dependsOn.some((n) => tasks.find((t) => t.id === n)?.status !== 'done')
    return (
      <li key={id} className="space-y-2 rounded-lg border p-3">
        <div className="flex items-start gap-2">
          <span className="text-xs text-muted-foreground">#{id}</span>
          <span className="min-w-0 flex-1 break-words text-sm font-medium">{task.title}</span>
          <span
            className={
              status === 'failed'
                ? 'shrink-0 text-xs text-destructive'
                : 'shrink-0 rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground'
            }
          >
            {status === 'waiting' && blocked
              ? t('projectTeam.blocked', 'Waiting for prerequisites')
              : labels[status]}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>
            {bot?.name ?? t('projectTeam.left', 'Member left')} · {seatFor(team, task.botId).role}
          </span>
          {depsText && (
            <span>
              {t('projectTeam.depends', 'Depends on')} {depsText}
            </span>
          )}
          {task.threadId !== threadId && (
            <span>{t('projectTeam.otherThread', 'Another thread')}</span>
          )}
        </div>
        {task.detail && <p className="whitespace-pre-wrap break-words text-sm">{task.detail}</p>}
        {task.result && (
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">{t('projectTeam.result', 'View result')}</summary>
            <p className="mt-2 whitespace-pre-wrap break-words">{task.result}</p>
            {status === 'done' && (
              <div className="flex flex-wrap gap-2">
                <CollectReport group={group} task={task} />
                <KnowledgeReview key={task.messageId} name={task.title} text={task.result} />
              </div>
            )}
          </details>
        )}
        {execution && status !== 'done' && status !== 'cancelled' && (
          <div className="flex flex-wrap gap-2">
            {status === 'running' ? (
              <Button size="xs" variant="outline" disabled={busy} onClick={() => void stop(task)}>
                <Square />
                {t('projectTeam.stop', 'Stop task')}
              </Button>
            ) : (
              <>
                {status === 'verify' && (
                  <Button
                    size="xs"
                    disabled={busy}
                    onClick={() => void save({ kind: 'accept', id })}
                  >
                    {t('projectTeam.handoff', 'Confirm completion and hand off')}
                  </Button>
                )}
                {status !== 'waiting' && (
                  <Button
                    size="xs"
                    variant="secondary"
                    disabled={busy || !choices.some((b) => b.id === task.botId)}
                    onClick={() => void save({ kind: 'start', id })}
                  >
                    {status === 'draft'
                      ? blocked
                        ? t('projectTeam.queue', 'Queue')
                        : t('projectTeam.start', 'Start')
                      : t('projectTeam.retry', 'Retry')}
                  </Button>
                )}
                <Button
                  size="xs"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => void save({ kind: 'cancel', id })}
                >
                  {t('projectTeam.cancelTask', 'Cancel task')}
                </Button>
              </>
            )}
          </div>
        )}
      </li>
    )
  }
  return (
    <>
      <Button size="xs" variant="ghost" onClick={() => setOpen(true)}>
        <ClipboardList />
        {t('projectTeam.board', 'Task board')} {tasks.length > 0 && `${done}/${tasks.length}`}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent scrollable className="max-h-[85vh] sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {t('projectTeam.boardTitle', 'Task board ·')} {group.name}
            </DialogTitle>
            <DialogDescription>
              {t(
                'projectTeam.boardHelp',
                'Tasks run one at a time. Once all prerequisites succeed and report completion, the next member receives their results. Confirm unclear reports manually.'
              )}
            </DialogDescription>
          </DialogHeader>
          {(stopError || error) && (
            <p role="alert" className="text-sm text-destructive">
              {stopError || error}
            </p>
          )}
          {!canCreate ? (
            <div className="flex items-center justify-between gap-2 rounded-lg bg-muted p-3 text-sm">
              <span>
                {execution
                  ? t('projectTeam.needWorker', 'Give a member review or execution access first.')
                  : t('projectTeam.needExecution', 'Switch to execution mode to assign tasks.')}
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setOpen(false)
                  configure()
                }}
              >
                {t('projectTeam.assign', 'Set roles')}
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => setCreating(!creating)}
              >
                <Plus />
                {t('projectTeam.newTask', 'New task')}
              </Button>
              {tasks.some((t) => t.status === 'draft') && (
                <Button size="sm" disabled={busy} onClick={() => void save({ kind: 'start' })}>
                  <Play />
                  {t('projectTeam.startDrafts', 'Start all drafts')}
                </Button>
              )}
              {tasks.length > 0 &&
                tasks.every((t) => t.status === 'done' || t.status === 'cancelled') && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => void save({ kind: 'clear' })}
                  >
                    {t('projectTeam.clearFinished', 'Clear finished tasks')}
                  </Button>
                )}
            </div>
          )}
          {creating && canCreate && (
            <div className="space-y-3 rounded-lg border p-3">
              <Input
                aria-label={t('projectTeam.taskName', 'Task name')}
                placeholder={t('projectTeam.taskName', 'Task name')}
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <Textarea
                aria-label={t('projectTeam.details', 'Task details')}
                placeholder={t(
                  'projectTeam.criteria',
                  'Instructions and acceptance criteria (optional)'
                )}
                maxLength={3000}
                value={detail}
                onChange={(e) => setDetail(e.target.value)}
              />
              <Select value={choice} onValueChange={setAssignee}>
                <SelectTrigger
                  aria-label={t('projectTeam.assignee', 'Assignee')}
                  className="w-full"
                >
                  <SelectValue placeholder={t('projectTeam.choose', 'Choose an assignee')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">
                    {t('projectTeam.smart', 'Match by role and workload')}
                    {assigned && ` · ${assigned.name}`}
                  </SelectItem>
                  {choices.map((b) => (
                    <SelectItem value={b.id} key={b.id}>
                      {b.name} · {seatFor(team, b.id).role}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {tasks.some((t) => t.status !== 'cancelled') && (
                <fieldset className="max-h-36 space-y-2 overflow-y-auto scrollbar-sleek text-sm">
                  <legend className="text-xs text-muted-foreground">
                    {t('projectTeam.prerequisites', 'Prerequisites (choose any)')}
                  </legend>
                  {tasks
                    .filter((t) => t.status !== 'cancelled')
                    .map((t) => (
                      <label key={t.id} className="flex items-center gap-2">
                        <Checkbox
                          checked={deps.includes(t.id)}
                          onCheckedChange={(checked) =>
                            setDeps((old) =>
                              checked ? [...old, t.id] : old.filter((n) => n !== t.id)
                            )
                          }
                        />
                        <span className="truncate">
                          #{t.id} {t.title}
                        </span>
                      </label>
                    ))}
                </fieldset>
              )}
              <div className="flex justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setCreating(false)}>
                  {t('projectTeam.collapse', 'Collapse')}
                </Button>
                <Button
                  size="sm"
                  disabled={
                    busy ||
                    !title.trim() ||
                    !choices.some((b) => b.id === assignee) ||
                    deps.length > 12
                  }
                  onClick={() => void create()}
                >
                  {t('projectTeam.saveDraft', 'Save draft')}
                </Button>
              </div>
            </div>
          )}
          {tasks.length ? (
            <ol className="space-y-2">{tasks.map(card)}</ol>
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {t(
                'projectTeam.noTasks',
                'No tasks yet. Create a development task, then add a review task that depends on it.'
              )}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
