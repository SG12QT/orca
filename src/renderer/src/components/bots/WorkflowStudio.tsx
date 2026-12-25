import { WorkflowSteps } from './WorkflowSteps'
import { useState } from 'react'
import { GitBranch, Plus, Play, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue
} from '@/components/ui/select'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import { seatFor, type TeamAction } from '../../../../shared/bots/project-team'
import { currentSteps, type Definition } from '../../../../shared/bots/team-workflow'
import { taskLabel } from './team-graph-data'

type Props = {
  group: BotGroup
  bots: readonly Bot[]
  save: (a: TeamAction) => Promise<boolean>
  saving: boolean
  error: string
  threadId?: string
  configure: () => void
  graph: (run: string) => void
}
type Step = Definition['steps'][number]
function blank(index: number): Step {
  return { title: '', detail: '', botId: '', dependsOn: index ? [index] : [] }
}
export default function WorkflowStudio(props: Props) {
  const { group, bots, saving, save, threadId, error, configure, graph } = props
  const team = group.team
  const templates = team?.workflows ?? []
  const [draft, set] = useState<Definition>()
  const [remove, confirm] = useState('')
  const [chosen, choose] = useState('')
  const [notice, notify] = useState('')
  const [feedback, reason] = useState('')
  const [target, select] = useState(0)
  const runs = Array.from(
    new Set(team?.tasks?.flatMap((t) => (t.workflowRunId ? [t.workflowRunId] : [])))
  ).toReversed()
  const run = runs.includes(chosen) ? chosen : runs[0]
  const all = team?.tasks?.filter((t) => t.workflowRunId === run && !!run) ?? []
  const tasks = currentSteps(all)
  const root = all[0]
  const allowed = team?.mode === 'execution'
  const missing = tasks.some(
    (t) =>
      seatFor(team, t.botId).access === 'discussion' ||
      !bots.some((b) => b.id === t.botId && !b.paused)
  )
  async function act(a: TeamAction, message = '') {
    notify('')
    if (!(await save(a))) {
      return
    }
    notify(message)
    if (a.kind === 'planFlow') {
      choose('')
      select(0)
    }
    if (a.kind === 'saveFlow') {
      set(undefined)
    }
    if (a.kind === 'rework') {
      select(0)
      reason('')
    }
    confirm('')
  }
  function changeRun(id: string) {
    choose(id)
    reason('')
    select(0)
    notify('')
  }
  function controls(control: 'start' | 'pause' | 'resume' | 'stop', title: string) {
    return (
      <Button
        key={control}
        size="sm"
        variant={control === 'start' ? 'default' : 'outline'}
        disabled={
          saving || ((control === 'start' || control === 'resume') && (!allowed || missing))
        }
        onClick={() => void act({ kind: 'controlFlow', run, control })}
      >
        {control === 'start' && <Play />}
        {title}
      </Button>
    )
  }
  return (
    <div className="mx-auto max-w-4xl space-y-5 text-sm" data-workflow-studio="">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <GitBranch className="size-5" />
            工作流
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            模板保存在本团队。先生成草稿，确认后启动。相互独立的步骤按团队并行数调度。
          </p>
        </div>
        <Button
          size="sm"
          disabled={!!draft || saving}
          onClick={() => {
            set({ name: '', id: '', version: 0, steps: [blank(0)] })
            notify('')
          }}
        >
          <Plus />
          新建模板
        </Button>
      </header>
      {(!allowed || missing) && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted p-3">
          <span>启动前请启用执行模式，检查成员权限和暂停状态。</span>
          <Button size="xs" variant="outline" onClick={configure}>
            成员分工
          </Button>
        </div>
      )}
      {error ? (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      ) : (
        notice && (
          <p role="status" className="text-status-success">
            {notice}
          </p>
        )
      )}
      {draft ? (
        <div className="space-y-3">
          <Input
            aria-label="工作流名称"
            placeholder="工作流名称，例如：开发与交叉评审"
            maxLength={100}
            value={draft.name}
            onChange={(e) => set({ ...draft, name: e.target.value })}
          />
          <WorkflowSteps draft={draft} set={set} team={team} bots={bots} />
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={draft.steps.length >= 16}
              onClick={() => set({ ...draft, steps: [...draft.steps, blank(draft.steps.length)] })}
            >
              <Plus />
              添加步骤
            </Button>
            <Button
              size="sm"
              className="ml-auto"
              variant="ghost"
              disabled={saving}
              onClick={() => set(undefined)}
            >
              取消
            </Button>
            <Button
              size="sm"
              disabled={
                saving ||
                !draft.name.trim() ||
                draft.steps.some((s) => !s.title.trim() || !s.botId || s.dependsOn.length > 12)
              }
              onClick={() =>
                void act(
                  {
                    kind: 'saveFlow',
                    id: draft.id || undefined,
                    version: draft.version || undefined,
                    name: draft.name,
                    steps: draft.steps
                  },
                  '模板已保存，现有运行不受影响'
                )
              }
            >
              保存模板
            </Button>
          </div>
        </div>
      ) : (
        <>
          {templates.length === 0 && (
            <p className="rounded-lg border border-dashed p-5 text-muted-foreground">
              暂无模板。可将开发、评审、测试与返工分配给不同成员，也可重复选择同一成员。
            </p>
          )}
          {templates.map((w) => (
            <div key={w.id} className="flex flex-wrap items-center gap-2 border-b pb-3">
              <div className="min-w-40 flex-1 break-all">
                <b>{w.name}</b>
                <span className="ml-2 text-xs text-muted-foreground">
                  v{w.version} · {w.steps.length} 步
                </span>
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                  {w.steps.map((s, i) => `#${i + 1} ${s.title}`).join('　')}
                </p>
              </div>
              <Button
                size="xs"
                variant="ghost"
                disabled={saving}
                onClick={() =>
                  remove === w.id
                    ? void act({ kind: 'removeFlow', id: w.id, version: w.version })
                    : confirm(w.id)
                }
              >
                {remove === w.id ? '确认删除模板' : '删除'}
              </Button>
              <Button size="xs" variant="outline" onClick={() => set(w)}>
                编辑
              </Button>
              <Button
                size="xs"
                disabled={saving}
                onClick={() =>
                  void act(
                    { kind: 'planFlow', id: w.id, version: w.version, threadId },
                    '草稿已同步到看板，尚未执行'
                  )
                }
              >
                生成草稿
              </Button>
            </div>
          ))}
          {root && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold">运行实例</h3>
                <Select value={run} onValueChange={changeRun}>
                  <SelectTrigger className="max-w-72">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {runs.map((id) => {
                      const t = team?.tasks?.find((t) => t.workflowRunId === id)
                      return (
                        <SelectItem key={id} value={id}>
                          {t?.workflowName ?? t?.title} · {id.slice(0, 8)}
                        </SelectItem>
                      )
                    })}
                  </SelectContent>
                </Select>
                <Button className="ml-auto" size="xs" variant="ghost" onClick={() => graph(run)}>
                  查看协作图
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {tasks.some((t) => t.status === 'draft') && controls('start', '启动本次草稿')}
                {tasks.some((t) => t.status === 'waiting' && !t.paused) &&
                  controls('pause', '暂停调度')}
                {tasks.some((t) => t.status === 'waiting' && t.paused) &&
                  controls('resume', '继续调度')}
                {tasks.some((t) => ['waiting', 'draft', 'failed', 'verify'].includes(t.status)) &&
                  controls('stop', '取消未执行和待处理步骤')}
              </div>
              <p className="text-xs text-muted-foreground">
                暂停或取消不打断正在运行的成员。需要打断时，请在任务看板操作。
              </p>
              {tasks.map((t) => (
                <section key={t.id} className="space-y-2 rounded-lg border p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="break-all">
                      #{t.id} {t.title}
                    </b>
                    <span className="text-xs text-muted-foreground">
                      {bots.find((b) => b.id === t.botId)?.name} · 第 {t.round ?? 1} 版 ·{' '}
                      {taskLabel(t)}
                    </span>
                    {t.checkpoint && <span className="text-xs">人工验收</span>}
                    <div className="ml-auto flex gap-2">
                      {t.status === 'verify' && (
                        <Button
                          size="xs"
                          disabled={saving || !allowed}
                          onClick={() => void act({ kind: 'accept', id: t.id })}
                        >
                          <Check />
                          验收通过
                        </Button>
                      )}
                      {t.status === 'failed' && (
                        <Button
                          size="xs"
                          variant="outline"
                          disabled={saving || !allowed}
                          onClick={() => void act({ kind: 'start', id: t.id })}
                        >
                          重试
                        </Button>
                      )}
                      {['done', 'failed', 'verify', 'cancelled'].includes(t.status) && (
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => {
                            select(target === t.id ? 0 : t.id)
                            reason('')
                          }}
                        >
                          从此返工
                        </Button>
                      )}
                    </div>
                  </div>
                  {!!t.dependsOn.length && (
                    <p className="text-xs text-muted-foreground">
                      依赖 {t.dependsOn.map((d) => `#${d}`).join('、')}
                    </p>
                  )}
                  {t.result && (
                    <details>
                      <summary className="cursor-pointer text-xs">执行报告</summary>
                      <p className="whitespace-pre-wrap break-all py-2">{t.result}</p>
                    </details>
                  )}
                  {target === t.id && (
                    <div className="space-y-2">
                      <Textarea
                        aria-label="返工原因"
                        value={feedback}
                        maxLength={1000}
                        onChange={(e) => reason(e.target.value)}
                        placeholder="填写问题和返工要求"
                      />
                      <Button
                        size="xs"
                        disabled={saving || !feedback.trim()}
                        onClick={() =>
                          void act(
                            { kind: 'rework', run, task: t.id, reason: feedback },
                            '已生成返工草稿，原记录可在协作图查看'
                          )
                        }
                      >
                        重新生成本步及下游草稿
                      </Button>
                    </div>
                  )}
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
