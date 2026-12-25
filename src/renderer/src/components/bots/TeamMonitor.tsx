import { useEffect, useState } from 'react'
import { Activity, ArrowUpRight, ChevronLeft, Pause, Play, RefreshCw, Server } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { readBotHostIds, readLiveBotHostIds } from '@/lib/bot-catalog-snapshot'
import { callBotRpc, type BotOnHost } from '@/lib/bot-hosts'
import { stampBotGroupHost } from '@/lib/bot-group-catalog-snapshot'
import { openBotGroup } from '@/lib/bot-group-catalog'
import { useBotHostLabels } from './use-bot-host-label'
import { tint } from './TeamCanvas'
import { peopleFor, seenAt, taskLabel, type Pulse } from './team-graph-data'
import TeamMap from './TeamMap'
import './team-motion.css'

type Host = BotOnHost['hostId']
type HostData = { id: Host; teams: Pulse[]; error?: string; at: number }
function project(p: Pulse) {
  return p.group.teamWorkspace?.path.split(/[\\/]/).findLast(Boolean) ?? '项目'
}
function usePulse(tick: number) {
  const [hosts, set] = useState<HostData[]>([])
  const [busy, wait] = useState(true)
  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      if (signal.aborted) {
        return
      }
      const ids = new Set<Host>(['local', ...readBotHostIds(), ...readLiveBotHostIds()])
      const live = new Set<Host>(['local', ...readLiveBotHostIds()])
      wait(true)
      set((prev) => prev.filter((d) => ids.has(d.id)))
      await Promise.all(
        [...ids].map(async (id) => {
          let data: HostData
          try {
            if (!live.has(id)) {
              throw new Error('offline')
            }
            const { teams } = await callBotRpc<{ teams: Pulse[] }>(
              { hostId: id },
              'bots.project.resources',
              { action: 'pulse' },
              { timeoutMs: 9000, signal, abortableLocal: true }
            )
            data = {
              id,
              at: Date.now(),
              teams: teams.map((t) => ({ ...t, group: stampBotGroupHost(id, t.group) }))
            }
          } catch {
            data = { id, at: Date.now(), teams: [], error: live.has(id) ? '读取失败' : '离线' }
          }
          if (!signal.aborted) {
            set((prev) => [...prev.filter((d) => d.id !== id), data])
          }
        })
      )
      if (!signal.aborted) {
        wait(false)
        timer = setTimeout(() => void refresh(), 5000)
      }
    }
    void refresh()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [tick])
  return { hosts, busy }
}
function summary(p: Pulse) {
  const tasks = p.group.team?.tasks?.filter((t) => !t.superseded) ?? []
  const active = tasks.filter((t) => t.status === 'running')
  const review = tasks.filter((t) => t.status === 'verify')
  const failed = tasks.filter((t) => t.status === 'failed')
  const waiting = tasks.filter((t) => t.status === 'waiting')
  const paused = waiting.filter((t) => t.paused)
  const pending = waiting.filter((t) => !t.paused)
  const done = tasks.filter((t) => t.status === 'done')
  const status =
    active.length || p.active.length
      ? '执行中'
      : failed.length
        ? '失败'
        : review.length
          ? '待验收'
          : pending.length
            ? '排队'
            : paused.length
              ? '已暂停'
              : tasks.some((t) => t.status === 'draft')
                ? '草稿'
                : tasks.length && done.length === tasks.length
                  ? '已完成'
                  : '空闲'
  const focus = active[0] ?? failed[0] ?? review[0] ?? pending[0] ?? paused[0]
  return { status, tasks, done, review, failed, waiting, active, focus }
}
const filters = ['全部', '执行中', '待处理', '空闲']
function cardKey(p: Pulse) {
  return JSON.stringify([p.group.hostId, p.group.id])
}
export default function TeamMonitor() {
  const [tick, refresh] = useState(0)
  const [animate, motion] = useState(true)
  const [host, choose] = useState('')
  const [tab, show] = useState('全部')
  const [query, filter] = useState('')
  const [detail, select] = useState('')
  const [error, warn] = useState('')
  const { hosts, busy } = usePulse(tick)
  const labels = useBotHostLabels(hosts.map((d) => d.id))
  const name = (id: Host) => (id === 'local' ? '本机' : (labels.get(id) ?? id))
  const teams = hosts.flatMap((d) => d.teams)
  const selected = teams.find((p) => cardKey(p) === detail)
  const list = teams
    .filter(
      (p) =>
        (!host || host === p.group.hostId) &&
        [p.group.name, project(p), name(p.group.hostId), ...p.members.map((m) => m.name)]
          .join(' ')
          .toLowerCase()
          .includes(query.trim().toLowerCase())
    )
    .map((p) => ({ p, ...summary(p) }))
  function match(t: string, s: string) {
    return (
      t === '全部' ||
      (t === '待处理'
        ? ['待验收', '失败', '已暂停', '排队'].includes(s)
        : t === '空闲'
          ? ['空闲', '草稿', '已完成'].includes(s)
          : t === s)
    )
  }
  const cards = list
    .filter((v) => match(tab, v.status))
    .sort(
      (a, b) =>
        Number(b.status === '执行中') - Number(a.status === '执行中') ||
        b.p.updatedAt - a.p.updatedAt
    )
  const stamp = Math.max(0, ...hosts.map((h) => h.at))
  return (
    <div className="mx-auto max-w-7xl space-y-5 p-5 text-sm" data-team-monitor="">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h1 className="flex items-center gap-2 text-lg font-semibold">
            <Activity className="size-5" />
            团队监控
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            项目 Agent Team · {hosts.filter((d) => !d.error).length}/{hosts.length} 台主机在线 · 每
            5 秒刷新 {stamp ? ` · ${new Date(stamp).toLocaleTimeString()}` : ''}
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => motion((v) => !v)}>
          {animate ? <Pause /> : <Play />}
          {animate ? '暂停动画' : '继续动画'}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => refresh((v) => v + 1)}>
          <RefreshCw className={busy && animate ? 'motion-safe:animate-spin' : ''} />
          刷新
        </Button>
      </div>
      {selected ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 border-b pb-3">
            <Button size="sm" variant="ghost" onClick={() => select('')}>
              <ChevronLeft />
              全部团队
            </Button>
            <span className="text-xs text-muted-foreground">
              {name(selected.group.hostId)} / {project(selected)}
            </span>
            <strong>{selected.group.name}</strong>
            <Button
              className="ml-auto"
              size="sm"
              onClick={() =>
                void openBotGroup(selected.group).catch(() => warn('打开失败，请检查项目连接。'))
              }
            >
              <ArrowUpRight />
              进入团队
            </Button>
          </div>
          {error && <p role="alert">{error}</p>}
          <TeamMap
            key={detail}
            group={selected.group}
            members={selected.members}
            active={selected.active}
            animate={animate}
          />
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button size="xs" variant={!host ? 'secondary' : 'ghost'} onClick={() => choose('')}>
              全部主机
            </Button>
            {hosts
              .toSorted((a, b) => name(a.id).localeCompare(name(b.id)))
              .map((d) => (
                <Button
                  key={d.id}
                  size="xs"
                  variant={host === d.id ? 'secondary' : 'ghost'}
                  onClick={() => choose(d.id)}
                >
                  <Server />
                  {name(d.id)}{' '}
                  <span className={d.error ? 'text-destructive' : 'text-muted-foreground'}>
                    {d.error ?? d.teams.length}
                  </span>
                </Button>
              ))}
            <Input
              className="ml-auto w-60 max-w-full"
              aria-label="搜索团队"
              placeholder="搜索项目、团队、成员"
              value={query}
              onChange={(e) => filter(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {filters.map((t) => (
              <button
                key={t}
                className={`rounded-xl border p-3 text-left hover:bg-muted ${
                  tab === t ? 'border-foreground bg-muted/50' : ''
                }`}
                onClick={() => show(t)}
              >
                <span className="block text-xs text-muted-foreground">{t}</span>
                <b className="mt-1 block text-xl tabular-nums">
                  {list.filter((v) => match(t, v.status)).length}
                </b>
              </button>
            ))}
          </div>
          {detail && (
            <Button size="xs" variant="ghost" onClick={() => select('')}>
              团队暂不可用，返回总览
            </Button>
          )}
          {!busy && !cards.length && (
            <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">
              当前范围没有符合条件的团队。离线主机不参与统计。
            </p>
          )}
          <div className="grid gap-3 @min-[760px]:grid-cols-2 @min-[1180px]:grid-cols-3">
            {cards.map(({ p, status, tasks, active, focus, done, review, failed, waiting }) => {
              const members = peopleFor(p.group, p.members)
              const working = new Set([
                ...p.active.map((e) => e.botId),
                ...active.map((t) => t.botId)
              ])
              const live = status === '执行中'
              return (
                <button
                  type="button"
                  data-team-card=""
                  key={cardKey(p)}
                  onClick={() => {
                    warn('')
                    select(cardKey(p))
                  }}
                  className="flex min-w-0 flex-col gap-3 rounded-xl border bg-background p-4 text-left transition-colors hover:border-foreground/50 hover:bg-muted/30"
                >
                  <div className="flex w-full items-center gap-2 text-xs text-muted-foreground">
                    <span className="truncate">
                      {name(p.group.hostId)} / {project(p)}
                    </span>
                    <span className={`ml-auto flex shrink-0 items-center gap-1 ${tint(status)}`}>
                      <span
                        className={`size-2 rounded-full bg-current ${
                          live && animate ? 'motion-safe:animate-pulse' : ''
                        }`}
                      />
                      {status}
                    </span>
                  </div>
                  <div className="w-full">
                    <h2 className="truncate font-semibold">{p.group.name}</h2>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      {focus
                        ? `#${focus.id} ${focus.title} · ${taskLabel(focus)}`
                        : p.active.length
                          ? `${working.size} 位成员正在处理消息`
                          : p.group.team?.mode === 'execution'
                            ? '执行模式'
                            : '讨论模式'}
                    </p>
                  </div>
                  <div className="flex w-full flex-wrap gap-1.5">
                    {members.map((m) => (
                      <span
                        title={m.agent}
                        key={m.id}
                        className={`inline-flex max-w-48 items-center gap-1.5 rounded-md px-2 py-1 text-xs ${
                          working.has(m.id)
                            ? 'bg-status-success-background text-status-success'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        <span
                          className={`size-1.5 shrink-0 rounded-full bg-current ${
                            animate && working.has(m.id) ? 'motion-safe:animate-pulse' : ''
                          }`}
                        />
                        <span className="truncate">{m.name}</span>
                      </span>
                    ))}
                  </div>
                  <div className="mt-auto w-full space-y-2 pt-2">
                    <div className="relative h-1 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full bg-foreground/65"
                        style={{
                          width: `${tasks.length ? (100 * done.length) / tasks.length : 0}%`
                        }}
                      />
                      {live && (
                        <div
                          className={`absolute inset-y-0 w-1/4 rounded-full bg-status-success ${
                            animate ? 'orca-team-activity' : ''
                          }`}
                        />
                      )}
                    </div>
                    <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                      <span>
                        完成 {done.length}/{tasks.length}
                      </span>
                      <span>等待 {waiting.length}</span>
                      <span>待验收 {review.length}</span>
                      <span className={failed.length ? 'text-destructive' : ''}>
                        失败 {failed.length}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">{seenAt(p.updatedAt)}</span>
                      <span>协作图 ↗</span>
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
