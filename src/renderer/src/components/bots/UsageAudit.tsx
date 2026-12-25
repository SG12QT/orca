import { TeamActivity } from './TeamActivity'
import { number, when, eventLabels, dimensions, describe } from './usage-audit-labels'
import { useEffect, useState } from 'react'
import { RefreshCw, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { listBotHosts, type BotOnHost } from '@/lib/bot-hosts'
import { useBotHostLabels } from './use-bot-host-label'
import { collect, totals, type Data, type Row } from './usage-audit-data'
import type { BotGroup } from '../../../../shared/bots/bot-group'

type Step = { id: string; label: string }
type Mode = '明细' | '执行记录' | '历史汇总'
export default function UsageAudit({
  group,
  history = false
}: {
  group?: BotGroup
  history?: boolean
}) {
  const [mode, show] = useState<Mode>(history ? '执行记录' : '明细')
  const [path, setPath] = useState<Step[]>([])
  const [data, set] = useState<Data[]>([])
  const [busy, wait] = useState(true)
  const [tick, refresh] = useState(0)
  const [query, search] = useState('')
  const [after, since] = useState('')
  const [until, to] = useState('')
  const [metric, select] = useState('全部')
  const [limit, more] = useState(60)
  const host = group?.hostId,
    room = group?.id
  const ids = data.map((d) => d.id)
  const names = useBotHostLabels(ids)
  function hostName(id: BotOnHost['hostId']) {
    return id === 'local' ? '本机' : (names.get(id) ?? id)
  }
  useEffect(() => {
    const ctl = new AbortController()
    const targets = host
      ? [host]
      : Array.from(new Set<BotOnHost['hostId']>(['local', ...listBotHosts().map((h) => h.hostId)]))
    wait(true)
    set([])
    void Promise.allSettled(
      targets.map(async (id) => {
        const d = await collect(id, room, ctl.signal)
        if (!ctl.signal.aborted) {
          set((prev) => [...prev, d])
        }
      })
    ).then(() => {
      if (!ctl.signal.aborted) {
        wait(false)
      }
    })
    return () => ctl.abort()
  }, [tick, host, room])
  const offset = room ? 3 : 0
  const index = path.length + offset
  const match = (at: number) =>
    (!after || at >= new Date(`${after}T00:00`).getTime()) &&
    (!until || at <= new Date(`${until}T23:59:59.999`).getTime())
  const includes = (values: unknown[]) =>
    values.join(' ').toLowerCase().includes(query.trim().toLowerCase())
  const rows = data
    .flatMap((d) => d.rows)
    .filter(
      (r) =>
        match(r.at) &&
        includes([
          hostName(r.host),
          r.event?.workspace,
          r.event?.room,
          r.event?.title,
          r.bot,
          r.model,
          r.fact?.agent,
          r.event?.agent,
          r.parent,
          r.event?.botId,
          r.fact?.session
        ]) &&
        (metric === '全部' ||
          (metric === '重试' && Number(r.event?.attempt) > 1) ||
          (metric === '失败' && r.failed) ||
          (metric === '未提供' && !r.fact))
    )
  const subset = rows.filter((r) => path.every((v, j) => describe(r, j + offset)[0] === v.id))
  const stats = totals(subset)
  const buckets = new Map<string, { label: string; list: Row[] }>()
  for (const r of subset) {
    const [id, label] = describe(r, index)
    if (!buckets.has(id)) {
      buckets.set(id, { label: index === 0 ? hostName(r.host) : label, list: [] })
    }
    buckets.get(id)?.list.push(r)
  }
  const lines = data
    .flatMap((d) => d.events.map((e) => ({ e, host: d.id, hostName: hostName(d.id) })))
    .filter(
      ({ e, hostName }) =>
        match(e.at) && includes([hostName, e.room, e.title, e.kind, e.bot, e.agent, e.result])
    )
    .sort((a, b) => b.e.at - a.e.at)
  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 p-4 text-sm" data-usage-audit="">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">
          {history ? '执行记录' : room ? '团队用量审计' : '用量中心'}
        </h2>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => refresh((v) => v + 1)}>
          <RefreshCw className={busy ? 'animate-spin' : ''} />
          {busy ? '读取中' : '刷新'}
        </Button>
      </div>
      {!room && (
        <div className="flex flex-wrap gap-1">
          {(['明细', '执行记录', '历史汇总'] as const).map((v) => (
            <Button
              key={v}
              size="sm"
              variant={mode === v ? 'secondary' : 'ghost'}
              onClick={() => {
                show(v)
                setPath([])
                search('')
              }}
            >
              {v}
            </Button>
          ))}
        </div>
      )}
      <div className="text-xs text-muted-foreground">
        当前范围 · {ids.map(hostName).join('、') || '正在连接'}
        {!room && ' · 仅已连接主机'}
        {busy && ' · 汇总中'}
      </div>
      {data.map((d) =>
        d.issues.length ? (
          <p key={d.id} className="text-destructive">
            {hostName(d.id)} · {d.issues.join('、')}
          </p>
        ) : null
      )}
      {mode !== '历史汇总' && (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            className="min-w-40 flex-1"
            placeholder="搜索项目、成员、模型或任务"
            value={query}
            onChange={(e) => {
              search(e.target.value)
              setPath([])
            }}
          />
          <Input
            className="w-40"
            type="date"
            aria-label="开始日期"
            value={after}
            onChange={(e) => since(e.target.value)}
          />{' '}
          至
          <Input
            className="w-40"
            type="date"
            aria-label="结束日期"
            value={until}
            onChange={(e) => to(e.target.value)}
          />
        </div>
      )}
      {mode === '历史汇总' ? (
        <>
          <p className="text-xs text-muted-foreground">
            来自主机已有的全部会话统计，含个人会话。与实时明细可能重叠，分开计算。费用为提供方统计模块的估算。
          </p>
          {data.map((d) =>
            d.snapshots.map(({ name, data: s }) => (
              <details key={d.id + name} className="rounded-lg border p-3">
                <summary className="cursor-pointer">
                  {hostName(d.id)} · {name}　
                  {!s.scanState.enabled
                    ? '未启用'
                    : s.scanState.isScanning
                      ? '扫描中'
                      : s.scanState.lastScanError
                        ? '扫描遇到问题'
                        : `${s.summary.sessions} 个会话`}
                  　{number(s.summary.totalTokens)} Token　
                  {s.summary.estimatedCostUsd == null
                    ? '未定价'
                    : `约 $${s.summary.estimatedCostUsd.toFixed(3)}`}
                  {s.summary.hasUnpricedModels ? '（部分未定价）' : ''}
                </summary>
                <p className="py-2 text-xs text-muted-foreground">
                  最近 {s.recentSessions.length} 个会话
                </p>
                {s.recentSessions.map((r) => (
                  <div
                    className="flex flex-wrap justify-between gap-1 border-t py-2"
                    key={r.sessionId}
                  >
                    <span>
                      {r.projectLabel} · {r.model ?? '未提供'} · {r.sessionId.slice(-10)}
                    </span>
                    <span>{number(r.totalTokens)}</span>
                  </div>
                ))}
              </details>
            ))
          )}
        </>
      ) : mode === '执行记录' ? (
        <>
          {!busy && !lines.length && (
            <p>暂无匹配的执行记录。升级后新增的任务状态与团队消息会记录在这里。</p>
          )}
          {lines.slice(0, limit).map(({ e, hostName, host }, i) => (
            <details
              key={[host, e.groupId, e.at, e.operation, i].join('/')}
              className="border-b pb-3"
            >
              <summary className="cursor-pointer break-words">
                <span className="text-muted-foreground">{when(e.at)}</span>　
                {eventLabels[e.kind] ?? e.kind}　{e.task ? `#${e.task} · ` : ''}
                {e.title} {e.attempt ? ` · 第 ${e.attempt} 次` : ''} {e.bot}
              </summary>
              <div className="mt-2 space-y-1 whitespace-pre-wrap break-all rounded-md bg-muted p-3 text-xs">
                <p>
                  {hostName} · {e.room} · {e.workspace}
                </p>
                <p>
                  {[e.agent, e.model, e.botId, e.run, e.key, e.message, e.operation]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {!!e.dependsOn?.length && <p>依赖任务 {e.dependsOn.join('、')}</p>}
                {e.result && <p>{e.result}</p>}
                {e.operation && <TeamActivity hostId={host} event={e} />}
              </div>
            </details>
          ))}
          {lines.length > limit && (
            <Button variant="outline" onClick={() => more((n) => n + 60)}>
              加载更多
            </Button>
          )}
        </>
      ) : (
        <>
          <div className="flex flex-wrap gap-1">
            {['全部', '重试', '失败', '未提供'].map((v) => (
              <Button
                key={v}
                size="xs"
                variant={metric === v ? 'secondary' : 'ghost'}
                onClick={() => {
                  select(v)
                  setPath([])
                }}
              >
                {v}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <Button size="xs" variant="ghost" onClick={() => setPath([])}>
              {room ? '本团队' : '全部主机'}
            </Button>
            {path.map(({ label }, i) => (
              <Button
                key={dimensions[i + offset]}
                variant="ghost"
                size="xs"
                className="max-w-full"
                onClick={() => setPath(path.slice(0, i + 1))}
              >
                <ChevronRight />
                <span className="truncate">{label}</span>
              </Button>
            ))}
          </div>
          <div className="rounded-xl border p-4">
            <div className="flex flex-wrap justify-between gap-2">
              <b className="text-xl tabular-nums">{number(stats.total)} Token</b>
              <span>
                用量记录 {subset.length - stats.missing} · 无报告 {stats.missing}
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-xs">
              {Object.entries({
                输入: stats.input,
                输出: stats.output,
                缓存读: stats.read,
                缓存写: stats.write,
                推理: stats.reasoning
              }).map(([label, value]) => (
                <span key={label}>
                  {label}　{number(value)}
                </span>
              ))}
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            升级后的原生会话 · 总数采用模型报告，仅汇总已知值。缓存与推理可能已计入总数，缺项以 —
            表示。回合报告不拆算成单次请求。
          </p>
          {!busy && !subset.length ? (
            <p>暂无匹配记录。尚未收到报告的历史会话可在用量中心的历史汇总中查看。</p>
          ) : index < dimensions.length ? (
            <>
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>{dimensions[index]}</span>
                <span>已知 Token</span>
              </div>
              {Array.from(buckets, ([id, bucket]) => ({
                id,
                ...bucket,
                stats: totals(bucket.list)
              }))
                .sort((a, b) => (b.stats.total ?? -1) - (a.stats.total ?? -1))
                .slice(0, limit)
                .map(({ id, label, stats: v, list }) => (
                  <button
                    key={id}
                    className="flex w-full items-center justify-between gap-4 border-b px-1 py-2 text-left hover:bg-muted"
                    onClick={() => setPath([...path, { id, label }])}
                  >
                    <span className="min-w-0 break-all">
                      {label}
                      <span className="block text-xs text-muted-foreground">
                        {Array.from(
                          new Set(
                            list.map((r) =>
                              [r.event?.agent ?? r.fact?.agent, r.model].filter(Boolean).join(' · ')
                            )
                          )
                        )
                          .slice(0, 3)
                          .join(' / ')}
                        {v.missing ? ` · 无报告 ${v.missing}` : ''}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2 tabular-nums">
                      {number(v.total)}
                      <ChevronRight className="size-4" />
                    </span>
                  </button>
                ))}
              {buckets.size > limit && (
                <Button variant="outline" onClick={() => more((n) => n + 60)}>
                  加载更多
                </Button>
              )}
            </>
          ) : (
            subset.map(({ event: e, fact: f, model }) => (
              <div
                key={f?.id ?? e?.operation}
                className="space-y-2 break-all rounded-lg border p-3"
              >
                <p>
                  {e?.bot} · {f?.agent ?? e?.agent} · {model} ·{' '}
                  {f?.level === 'request' ? '提供方请求增量' : f ? '提供方回合报告' : '未提供用量'}
                </p>
                <p>会话　{e?.session ?? f?.session}</p>
                <p>轮次　{f?.turn ?? e?.operation}</p>
                <p>记录　{f?.id ?? '—'}</p>
                {e?.message && <p>消息　{e.message}</p>}
              </div>
            ))
          )}
        </>
      )}
    </div>
  )
}
