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
const labels = {
  draft: '草稿',
  waiting: '等待中',
  running: '执行中',
  failed: '失败',
  verify: '待确认',
  done: '已完成',
  cancelled: '已取消'
}
export function ProjectTaskBoard({ group, bots, threadId, save, saving, error, configure }: Props) {
  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [title, setTitle] = useState('')
  const [detail, setDetail] = useState('')
  const [assignee, setAssignee] = useState('')
  const [deps, setDeps] = useState<number[]>([])
  const [stopping, setStopping] = useState(false)
  const [stopError, setStopError] = useState('')
  const team = group.team
  const tasks = team?.tasks ?? []
  const choices = bots.filter((b) => seatFor(team, b.id).access !== 'discussion' && !b.paused)
  const execution = team?.mode === 'execution'
  const done = tasks.filter((t) => t.status === 'done').length
  const busy = saving || stopping
  const canCreate = execution && choices.length > 0
  async function create() {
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
    } finally {
      setStopping(false)
    }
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
            {status === 'waiting' && blocked ? '等待前置任务' : labels[status]}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>
            {bot?.name ?? '成员已离开'} · {seatFor(team, task.botId).role}
          </span>
          {depsText && <span>依赖 {depsText}</span>}
          {task.threadId !== threadId && <span>其他话题</span>}
        </div>
        {task.detail && <p className="whitespace-pre-wrap break-words text-sm">{task.detail}</p>}
        {task.result && (
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">查看结果</summary>
            <p className="mt-2 whitespace-pre-wrap break-words">{task.result}</p>
          </details>
        )}
        {execution && status !== 'done' && status !== 'cancelled' && (
          <div className="flex flex-wrap gap-2">
            {status === 'running' ? (
              <Button size="xs" variant="outline" disabled={busy} onClick={() => void stop(task)}>
                <Square />
                停止执行
              </Button>
            ) : (
              <>
                {status === 'verify' && (
                  <Button
                    size="xs"
                    disabled={busy}
                    onClick={() => void save({ kind: 'accept', id })}
                  >
                    确认完成并交接
                  </Button>
                )}
                {status !== 'waiting' && (
                  <Button
                    size="xs"
                    variant="secondary"
                    disabled={busy || !choices.some((b) => b.id === task.botId)}
                    onClick={() => void save({ kind: 'start', id })}
                  >
                    {status === 'draft' ? (blocked ? '加入等待' : '启动') : '重试'}
                  </Button>
                )}
                <Button
                  size="xs"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => void save({ kind: 'cancel', id })}
                >
                  取消任务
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
        任务看板 {tasks.length > 0 && `${done}/${tasks.length}`}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>任务看板 · {group.name}</DialogTitle>
            <DialogDescription>
              同一团队依次执行。前置任务全部成功并报告完成后，系统自动将结果交给下一位。报告不明确时请手动确认。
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
                {execution ? '请先给成员分配复核或执行权限。' : '切换到执行模式后，即可分配任务。'}
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setOpen(false)
                  configure()
                }}
              >
                设置分工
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
                新建任务
              </Button>
              {tasks.some((t) => t.status === 'draft') && (
                <Button size="sm" disabled={busy} onClick={() => void save({ kind: 'start' })}>
                  <Play />
                  启动所有草稿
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
                    清空已结束任务
                  </Button>
                )}
            </div>
          )}
          {creating && canCreate && (
            <div className="space-y-3 rounded-lg border p-3">
              <Input
                aria-label="任务名称"
                placeholder="任务名称"
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <Textarea
                aria-label="任务说明"
                placeholder="任务说明与验收标准（可选）"
                maxLength={3000}
                value={detail}
                onChange={(e) => setDetail(e.target.value)}
              />
              <Select value={assignee} onValueChange={setAssignee}>
                <SelectTrigger aria-label="执行人" className="w-full">
                  <SelectValue placeholder="选择执行人" />
                </SelectTrigger>
                <SelectContent>
                  {choices.map((b) => (
                    <SelectItem value={b.id} key={b.id}>
                      {b.name} · {seatFor(team, b.id).role}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {tasks.some((t) => t.status !== 'cancelled') && (
                <fieldset className="max-h-36 space-y-2 overflow-y-auto text-sm">
                  <legend className="text-xs text-muted-foreground">前置任务（可多选）</legend>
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
                  收起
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
                  保存草稿
                </Button>
              </div>
            </div>
          )}
          {tasks.length ? (
            <ol className="space-y-2">{tasks.map(card)}</ol>
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">
              暂无任务。先创建开发任务，再添加依赖它的复核任务。
            </p>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
