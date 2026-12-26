import { useCollaboration, useTeamRequest } from './TeamCollaboration'
import { useEffect, useState, useRef } from 'react'
import { ArrowUp, FlaskConical, UsersRound, MessagesSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectValue,
  SelectItem
} from '@/components/ui/select'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import type { Order } from '../../../../shared/bots/leader-schema'
import type { ProjectTeam, TeamTask, TeamAction } from '../../../../shared/bots/project-team'
import { commandTeam } from '../../../../shared/bots/leader-engine'
import { readyTask } from '../../../../shared/bots/project-team-tasks'
import { advanceDemo, demoStaff, sampleText, sandboxTeam, uid } from './leader-demo'
import { LeaderPlan } from './LeaderPlan'
import { StudioAvatar } from './StudioDesk'
import { Artifacts, LeaderActivity } from './LeaderActivity'
import { TeamUnitEditor } from './TeamUnitEditor'
import type { TeamPage } from './TeamPageNav'
import { botErrorText } from './bot-presentation'

export function LeaderDesk({
  group,
  bots,
  threadId,
  navigate,
  page,
  saving,
  save,
  error
}: {
  group: BotGroup
  bots: Bot[]
  threadId?: string
  navigate: (v: TeamPage) => void
  page: TeamPage
  saving: boolean
  save: (a: TeamAction) => Promise<boolean>
  error: string
}) {
  const [simulation, set] = useState<ProjectTeam>()
  const demo = !!simulation
  const [trial, trialMode] = useState<ProjectTeam>()
  const [message, type] = useState('')
  const [alert, warn] = useState('')
  const [selected, select] = useState<number>()
  const [history, inspect] = useState('')
  const log = useRef<HTMLDivElement>(null)
  const team = simulation ?? group.team
  useTeamRequest(group, message, type)
  const collab = useCollaboration(group, bots, message, !demo && page === 'leader', (preview) => {
    try {
      const initial = preview()
      warn('')
      inspect('')
      select(undefined)
      trialMode(initial)
      set(initial)
    } catch (e) {
      warn(botErrorText(e))
    }
  })
  const office = team?.office
  const events = office?.events ?? []
  const runs = events.filter(
    (e) =>
      e.kind === 'owner' &&
      team?.tasks?.some((t) => t.id === e.task && t.directive?.kind === 'brief')
  )
  const run = history || office?.active || runs.at(-1)?.run || ''
  const leader = (demo && !trial ? demoStaff : bots).find((b) => b.id === office?.leader)
  const visible = ['leader', 'activity', 'artifacts', 'unit'].includes(page)
  useEffect(() => {
    if (
      !simulation ||
      (!simulation.tasks?.some((t) => t.status === 'running') &&
        !readyTask(simulation.tasks ?? [], simulation.parallelism))
    ) {
      return
    }
    const timer = setTimeout(() => set(advanceDemo(simulation)), 1000)
    return () => clearTimeout(timer)
  }, [simulation])
  useEffect(() => {
    if (page === 'leader' && log.current) {
      log.current.scrollTop = log.current.scrollHeight
    }
  }, [page, events.length, demo])
  function reset() {
    if (!trial) {
      type('')
    }
    trialMode(undefined)
    set(undefined)
    warn('')
    select(undefined)
    inspect('')
    navigate('leader')
  }
  function startDemo() {
    reset()
    set(commandTeam(sandboxTeam(), { op: 'say', text: sampleText }, uid))
  }
  async function send(a: Order) {
    warn('')
    try {
      if (simulation) {
        if (a.op === 'bind') {
          return
        }
        set(commandTeam(simulation, a, uid))
      } else if (!(await save({ kind: 'leader', input: a }))) {
        return
      }
      if (a.op === 'say') {
        collab.reset()
        type('')
        inspect('')
      }
      if (a.op === 'bind' || a.op === 'review') {
        navigate('leader')
      }
    } catch (e) {
      warn(botErrorText(e))
    }
  }
  if (!visible) {
    return null
  }
  const display = demo ? alert : alert || error
  const scope = {
    group,
    team: team!,
    demo,
    send,
    busy: saving,
    run,
    selected,
    open: (t: TeamTask) => {
      select(t.id)
      inspect(t.workflowRunId ?? '')
      navigate('artifacts')
    }
  }
  function submit() {
    if (!trial && message.trim() && !saving && !collab.disabled) {
      void send({ op: 'say', text: message, threadId, invite: collab.invite })
    }
  }
  return (
    <div data-leader-desk className="flex min-h-0 min-w-0 flex-1 flex-col">
      {display && (
        <p role="alert" className="px-5 py-2 text-sm text-destructive">
          {display}
        </p>
      )}
      {demo && (
        <div
          data-simulation
          className="flex flex-wrap items-center justify-center gap-2 bg-muted px-3 py-1 text-xs"
        >
          <FlaskConical className="size-4" />
          {trial
            ? '协作预演 · 模拟分工与回传，不会派发真实任务'
            : '模拟演练 · 固定示例，不调用模型、不写入项目'}
          <Button
            size="xs"
            variant="outline"
            onClick={() => {
              if (trial) {
                set(trial)
                inspect('')
                select(undefined)
                navigate('leader')
              } else {
                startDemo()
              }
            }}
          >
            重新演练
          </Button>
          <Button size="xs" variant="ghost" onClick={reset}>
            退出演练
          </Button>
        </div>
      )}
      {page === 'unit' && !demo ? (
        <div className="flex-1 overflow-auto p-5">
          <TeamUnitEditor group={group} bots={bots} bind={send} busy={saving} />
        </div>
      ) : !office || !team ? (
        <div className="m-auto w-full max-w-lg space-y-5 overflow-auto p-8">
          <UsersRound className="size-8 text-muted-foreground" />
          <h2 className="text-xl font-semibold">和团队负责人聊需求</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            选择一位负责人，由他评估需求、安排成员并汇报进度。你可以指定哪些产物需要先审查。原来的消息仍在「群聊」。
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => navigate('unit')}>设置研发组</Button>
            <Button variant="outline" data-try-leader onClick={startDemo}>
              <FlaskConical />
              演练 AscendC 算子研发组
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-3 px-6 py-3">
            {leader && <StudioAvatar actor={leader} small />}
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-sm font-semibold">{office.name}</h2>
              <p className="truncate text-xs text-muted-foreground">
                {leader?.name ?? '负责人'} · {team.seats.length} 人 · {office.area}
              </p>
            </div>
            {!demo && (
              <Button size="xs" variant="ghost" onClick={startDemo}>
                <FlaskConical />
                模拟演练
              </Button>
            )}
            {page !== 'leader' && runs.length > 0 && (
              <Select
                value={run}
                onValueChange={(r) => {
                  select(undefined)
                  inspect(r)
                }}
              >
                <SelectTrigger className="max-w-64">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {runs.toReversed().map((e, i) => (
                    <SelectItem key={e.run} value={e.run}>
                      {runs.length - i} · {e.text.slice(0, 20)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          {page === 'leader' ? (
            <>
              <div ref={log} className="min-h-0 flex-1 overflow-auto">
                <div className="mx-auto max-w-3xl space-y-5 p-5">
                  {!events.length && (
                    <div className="space-y-3 py-10">
                      <MessagesSquare className="size-6 text-muted-foreground" />
                      <h3 className="font-semibold">这次需要团队解决什么问题？</h3>
                      <p className="text-sm text-muted-foreground">
                        可以先讨论，也可以提出需求。负责人会在实际分派工作前请你确认计划和审查节点。
                      </p>
                    </div>
                  )}
                  {events.map((e, i) => {
                    if (e.kind === 'route' || e.kind === 'review') {
                      return null
                    }
                    if (e.kind === 'system') {
                      return (
                        <p key={i} className="text-center text-xs text-muted-foreground">
                          {e.text}
                        </p>
                      )
                    }
                    return e.kind === 'owner' ? (
                      <p
                        key={i}
                        className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-muted px-4 py-3 text-sm"
                      >
                        {e.text}
                      </p>
                    ) : (
                      <div key={i} className="space-y-1">
                        <div className="text-xs text-muted-foreground">
                          团队负责人 · {new Date(e.at).toLocaleTimeString()}
                        </div>
                        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                          {e.text}
                        </p>
                      </div>
                    )
                  })}
                  <LeaderPlan {...scope} key={office.active} />
                </div>
              </div>
              <div className="mx-auto w-full max-w-3xl space-y-2 p-4">
                {collab.controls}
                <div className="flex items-end gap-2 rounded-2xl border bg-background p-2 shadow-sm">
                  <Textarea
                    aria-label="给负责人发消息"
                    value={message}
                    disabled={saving || !!trial}
                    rows={2}
                    maxLength={2400}
                    onChange={(e) => type(e.target.value)}
                    className="max-h-40 min-h-14 resize-none border-0 shadow-none focus-visible:ring-0"
                    placeholder={
                      demo ? '模拟消息，仅演练 UT 示例' : '和负责人聊需求、调整计划或补充要求…'
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault()
                        submit()
                      }
                    }}
                  />
                  <Button
                    size="icon"
                    aria-label="发送给负责人"
                    disabled={saving || !!trial || collab.disabled || !message.trim()}
                    onClick={submit}
                  >
                    <ArrowUp />
                  </Button>
                </div>
                <p className="text-center text-xs text-muted-foreground">
                  {demo
                    ? '模拟会话仅保存在当前页面'
                    : office.active
                      ? '执行中补充要求会暂停新派工。工具授权请在群聊处理。'
                      : '仅发送给负责人 · Shift + Enter 换行'}
                </p>
              </div>
            </>
          ) : (
            <div className="mx-auto min-h-0 w-full max-w-5xl flex-1 overflow-auto p-6">
              {page === 'unit' ? (
                <p className="text-sm">模拟研发组使用固定岗位，退出演练后可设置真实团队。</p>
              ) : !run ? (
                '暂无协作记录'
              ) : page === 'activity' ? (
                <LeaderActivity key={run} {...scope} />
              ) : (
                <Artifacts {...scope} />
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
