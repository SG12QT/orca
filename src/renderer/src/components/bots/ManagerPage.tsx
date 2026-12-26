import { useEffect, useRef, useState } from 'react'
import { BriefcaseBusiness, MessagesSquare, Play, RefreshCw, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useBotGroups } from '@/lib/bot-group-list'
import { getRepoExecutionHostId } from '../../../../shared/execution-host/execution-host'
import { getRepoMainWorktreeId } from '../../../../shared/worktree/id'
import {
  blankBook,
  notebook,
  profiles,
  type Notebook,
  type Approval
} from '../../../../shared/bots/pm-schema'
import { commandPm, startPm, pmRoles, type Run } from '../../../../shared/bots/pm-engine'
import { demoPlan, demoNext } from '../../../../shared/bots/pm-demo'
import { openPm, type TeamTarget } from './ProjectTeamMenu'
import { openCreatedBotGroup } from './bot-create-open'
import { botErrorText } from './bot-presentation'
import { useBotHostLabels } from './use-bot-host-label'
import { PmSettings } from './PmSettings'
import { attention, phases, PmRunView } from './PmRunView'
import { askPm, dispatchPm, pmBook } from './pm-client'

const tabs = { chat: '对话', work: '工作记录', todo: '待处理', settings: '目标与记忆' }
export default function ManagerPage({ target: t }: { target: TeamTarget }) {
  const global = !t.id
  const [tab, select] = useState(t.pm ?? 'chat')
  const [book, set] = useState<Notebook>()
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const [text, type] = useState('')
  const [demo, simulate] = useState<Run>()
  const [writes, allow] = useState(false)
  const [review, check] = useState(false)
  const [reload, refresh] = useState(0)
  const lock = useRef(false)
  const groups = useBotGroups(true)
  const runs = groups
    .filter(
      (g) => g.team?.pm && (global || (g.hostId === t.hostId && g.teamWorkspace?.id === t.id))
    )
    .sort((a, b) => b.createdAt - a.createdAt)
  const todo = runs.filter((g) => attention(g.team!))
  const projects = useAppStoreKey('repos').filter(
    (r) =>
      !getRepoExecutionHostId(r).startsWith('ssh:') && !/[\\/]\.orca[\\/]bots[\\/]/iu.test(r.path)
  )
  const labels = useBotHostLabels([
    t.hostId,
    ...projects.map(getRepoExecutionHostId),
    ...runs.map((g) => g.hostId)
  ])
  const host = (id: TeamTarget['hostId']) => (id === 'local' ? '本机' : (labels.get(id) ?? id))
  const draft = book?.draft
  const launched = runs.some((g) => g.team?.pm?.plan.id === draft?.id)
  useEffect(() => {
    let live = true
    pmBook(t)
      .then((b) => {
        if (live) {
          set(b)
        }
      })
      .catch((e) => {
        if (live) {
          warn(botErrorText(e))
        }
      })
    return () => {
      live = false
    }
  }, [t, reload])
  useEffect(() => {
    if (!demo) {
      return
    }
    const timer = setTimeout(() => simulate(demoNext(demo)), 390)
    return () => clearTimeout(timer)
  }, [demo])
  async function request(fn: () => Promise<void>) {
    if (lock.current) {
      return
    }
    lock.current = true
    wait(true)
    warn('')
    try {
      await fn()
    } catch (e) {
      warn(botErrorText(e))
    } finally {
      lock.current = false
      wait(false)
    }
  }
  function send() {
    if (!text.trim() || !book) {
      return
    }
    void request(async () => {
      const p = await askPm(t, { ...book, draft: launched ? undefined : draft }, text.trim(), runs)
      const history = [...book.history, { user: p.text, answer: p.answer, at: Date.now() }].slice(
        -40
      )
      set(await pmBook(t, { ...book, history, draft: p.steps.length ? p : undefined }))
      type('')
      allow(false)
      check(false)
    })
  }
  function example() {
    const p = demoPlan(text.trim() || '复杂 AscendC 算子开发，跨组并行分析并演练审查返工')
    const sample = { ...blankBook(), draft: p }
    simulate(startPm(sample, { planId: p.id, version: 0, writes: true, review: false }, pmRoles(p)))
  }
  function approve(a: Approval) {
    if (!book) {
      return
    }
    void request(async () => {
      await dispatchPm(t, book, a)
    })
  }
  if (demo) {
    return (
      <PmRunView
        team={demo}
        close={() => simulate(undefined)}
        send={(c) => {
          try {
            simulate(commandPm(demo, c))
            warn('')
          } catch (e) {
            warn(botErrorText(e))
          }
        }}
        error={error}
      />
    )
  }
  return (
    <section
      data-pm-page={tab}
      className="h-full min-h-0 min-w-0 flex-1 overflow-auto bg-background text-sm"
    >
      <div className="mx-auto flex min-h-full max-w-4xl flex-col gap-5 px-6 py-6">
        <header className="flex items-center gap-3">
          <BriefcaseBusiness className="size-5" />
          <div className="min-w-0 flex-1">
            <h1 className="text-base font-semibold">
              项目经理 · {global ? '全部项目' : t.path.split(/[\\/]/u).findLast(Boolean)}
            </h1>
            <p className="truncate text-xs text-muted-foreground" title={t.path}>
              本机 PM · gpt-6.3-astra{global ? '' : `　/　${host(t.hostId)} · ${t.path}`}
            </p>
          </div>
          {!global && (
            <Button size="sm" variant="ghost" onClick={() => openPm()}>
              全部项目
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            title="刷新对话"
            disabled={busy}
            onClick={() => {
              warn('')
              set(undefined)
              refresh(reload + 1)
              allow(false)
            }}
          >
            <RefreshCw />
          </Button>
        </header>
        <nav className="flex flex-wrap gap-1 border-b pb-2">
          {(Object.keys(tabs) as (keyof typeof tabs)[]).map((k) => (
            <Button
              key={k}
              size="sm"
              variant={tab === k ? 'secondary' : 'ghost'}
              onClick={() => select(k)}
            >
              {tabs[k]}
              {k === 'todo' && todo.length ? ` ${todo.length}` : ''}
            </Button>
          ))}
        </nav>
        {error && (
          <p className="break-words text-destructive" role="alert">
            {error}
          </p>
        )}
        {tab === 'settings' && book && (
          <PmSettings
            initial={book}
            global={global}
            busy={busy}
            save={(b) =>
              void request(async () => {
                set(await pmBook(t, notebook.parse(b)))
                select('chat')
              })
            }
          />
        )}
        {tab === 'chat' && (
          <>
            {global && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">选择项目后可派发</span>
                {projects.map((r) => {
                  const hostId = getRepoExecutionHostId(r)
                  return (
                    <Button
                      key={r.id}
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        openPm({ id: getRepoMainWorktreeId(r), hostId, path: r.path, repoId: r.id })
                      }
                    >
                      {r.displayName} · {host(hostId)}
                    </Button>
                  )
                })}
              </div>
            )}
            <div className="flex-1 space-y-5">
              {!book?.history.length && (
                <article className="space-y-3 py-8">
                  <MessagesSquare className="size-6 text-muted-foreground" />
                  <h2 className="text-lg font-medium">
                    {global ? '今天想了解哪个项目？' : '说说你想完成什么'}
                  </h2>
                  <p className="text-muted-foreground">
                    {global
                      ? '我可以汇总各主机的工作进度和待处理事项。'
                      : '我会按需求选择能力和成员。你确认方案后，我只在当前项目主机派发。'}
                  </p>
                  {book?.goal && <p>当前目标 · {book.goal}</p>}
                </article>
              )}
              {book?.history.map((h, i) => (
                <article key={i} className="space-y-4 whitespace-pre-wrap break-words">
                  <p className="ml-auto w-fit max-w-[85%] rounded-2xl bg-muted px-4 py-3">
                    {h.user}
                  </p>
                  <p>{h.answer}</p>
                </article>
              ))}
              {draft && !launched && !global && (
                <article className="space-y-4 rounded-xl border p-4">
                  <strong>待确认计划 · {pmRoles(draft).length} 名成员</strong>
                  {draft.steps.map((x, i) => (
                    <div key={i}>
                      <p>
                        #{i + 1}　{x.area} · {x.role} · {x.write ? '写入' : '只读'}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {profiles[x.role].model}　
                        {x.after.length ? `依赖 ${x.after.join('、')}` : '可直接开始'}
                      </p>
                      <p>{x.objective}</p>
                    </div>
                  ))}
                  <div className="text-xs text-muted-foreground">
                    仅 {host(t.hostId)} · 最多 {book.calls} 次调用 · {book.tokenLimit || '不限'}{' '}
                    Token · 复用成员时沿用其模型
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    {draft.steps.some((x) => x.write) && (
                      <label>
                        <input
                          type="checkbox"
                          checked={writes}
                          onChange={(e) => allow(e.target.checked)}
                        />{' '}
                        授权标注的步骤写入
                      </label>
                    )}
                    <label>
                      <input
                        type="checkbox"
                        checked={review}
                        onChange={(e) => check(e.target.checked)}
                      />{' '}
                      逐步验收
                    </label>
                    <Button
                      size="sm"
                      data-pm-start
                      disabled={
                        busy || !!text.trim() || (!writes && draft.steps.some((x) => x.write))
                      }
                      onClick={() =>
                        approve({ planId: draft.id, version: book.version, writes, review })
                      }
                    >
                      确认派发
                    </Button>
                  </div>
                </article>
              )}
            </div>
          </>
        )}
        {tab !== 'settings' && (
          <div className="space-y-2">
            {(tab === 'todo' ? todo : tab === 'work' ? runs : runs.slice(0, 3)).map((g) => (
              <Button
                variant="outline"
                className="flex w-full justify-between gap-3"
                key={g.hostId + g.id}
                onClick={() => openCreatedBotGroup(g)}
              >
                <span className="truncate">{g.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {host(g.hostId)} · {attention(g.team!) ? '待处理' : phases[g.team!.pm!.phase]}
                </span>
              </Button>
            ))}
            {((tab === 'todo' && !todo.length) || (tab === 'work' && !runs.length)) && (
              <p className="text-muted-foreground">当前没有可显示的记录</p>
            )}
          </div>
        )}
        {tab === 'chat' && (
          <div className="sticky bottom-0 space-y-2 rounded-2xl border bg-background p-3 shadow-sm">
            <textarea
              data-pm-input
              className="w-full resize-none bg-transparent p-1 outline-none"
              rows={3}
              maxLength={2400}
              disabled={busy}
              value={text}
              placeholder={
                global ? '询问进度，或选择项目开始工作…' : '输入需求或调整方案，Ctrl + Enter 发送…'
              }
              onChange={(e) => type(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  send()
                }
              }}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button data-pm-demo variant="ghost" size="sm" disabled={busy} onClick={example}>
                <Play />
                模拟演练
              </Button>
              <span className="mr-auto text-xs text-muted-foreground">
                演练不调用模型、不写入项目
              </span>
              <Button size="sm" disabled={busy || !book || !text.trim()} onClick={send}>
                <Send />
                {busy ? '处理中…' : '发送给 PM'}
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
