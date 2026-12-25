import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { listBotHosts } from '@/lib/bot-hosts'
import { useBots } from '@/lib/bot-catalog'
import { useBotHostLabels } from './use-bot-host-label'
import {
  getRepoExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { getRepoMainWorktreeId } from '../../../../shared/worktree/id'
import type { ReviewInbox, RolePackage } from '../../../../shared/bots/role-package'
import { botErrorText } from './bot-presentation'
import { manage, normalize, kinds, type Source } from './role-client'
import { RoleEditor } from './RoleEditor'
import { RoleDelivery } from './RoleDelivery'

type Feed = { hostId: ExecutionHostId; inbox?: ReviewInbox; error?: string }
type Props = { view: 'review' | 'releases' | 'delivery' }
export default function RoleDesk({ view }: Props) {
  const bots = useBots(true, 'roster')
  const repos = useAppStoreKey('repos')
  const [feeds, setFeeds] = useState<Feed[]>([])
  const [catalog, setCatalog] = useState<RolePackage[]>([])
  const [id, select] = useState('')
  const [role, pick] = useState('')
  const [error, fail] = useState('')
  const [tick, refresh] = useState(0)
  const [loading, wait] = useState(false)
  const [busy, lock] = useState(false)
  const hosts = Array.from(
    new Set<ExecutionHostId>([
      'local',
      ...listBotHosts().map((h) => h.hostId),
      ...bots.filter((b) => !b.shareViewer).map((b) => b.hostId)
    ])
  )
  const names = useBotHostLabels(hosts)
  const label = (host: ExecutionHostId) => (host === 'local' ? '本机' : (names.get(host) ?? host))
  useEffect(() => {
    let live = true
    fail('')
    wait(true)
    const requests = [
      manage<RolePackage[]>('local', { op: 'catalog' })
        .then((rows) => {
          if (live) {
            setCatalog(rows)
          }
        })
        .catch((e: unknown) => {
          if (live) {
            fail(botErrorText(e))
          }
        })
    ]
    if (view === 'review') {
      const targets = Array.from(
        new Set<ExecutionHostId>(['local', ...listBotHosts().map((h) => h.hostId)])
      )
      setFeeds([])
      requests.push(
        ...targets.map(async (hostId) => {
          const next: Feed = { hostId }
          try {
            next.inbox = await manage<ReviewInbox>(hostId, { op: 'inbox' })
          } catch (e) {
            next.error = botErrorText(e)
          }
          if (live) {
            setFeeds((prev) => [...prev, next])
          }
        })
      )
    }
    void Promise.all(requests).finally(() => {
      if (live) {
        wait(false)
      }
    })
    return () => {
      live = false
    }
  }, [tick, view])
  const queue = feeds.flatMap(
    (f) => f.inbox?.queue.map((row) => ({ ...row, hostId: f.hostId })) ?? []
  )
  const key = (s: Source) => JSON.stringify([s.hostId, s.id])
  const selected = queue.find((row) => key(row) === id) ?? queue[0]
  const active = Array.from(new Set(catalog.map((p) => normalize(p.role)))).map((k) =>
    catalog.find((p) => normalize(p.role) === k)!
  )
  const pack =
    active.find((p) => p.role === role) ??
    (role === '' || view === 'delivery' ? active[0] : undefined)
  const origin = (s: Source) =>
    repos.find((r) => r.id === s.repo && getRepoExecutionHostId(r) === s.hostId)?.displayName ??
    s.repo
  const reload = () => refresh((n) => n + 1)
  async function finish(s: Source, decision: 'private' | 'rejected' | 'published') {
    await manage(s.hostId, { op: 'decision', decision, id: s.id, reviewed: true })
    reload()
  }
  async function handle(s: Source, choice: 'private' | 'rejected') {
    lock(true)
    try {
      await finish(s, choice)
    } catch (e) {
      toast.error(botErrorText(e))
    } finally {
      lock(false)
    }
  }
  return (
    <div className="flex min-h-0 flex-1 text-sm" data-role-desk="">
      <aside className="w-64 shrink-0 space-y-2 overflow-auto border-r bg-worktree-sidebar p-3 scrollbar-sleek">
        <div className="flex items-center justify-between">
          <span className="font-medium">
            {view === 'review' ? '研究候选' : '全局角色'} ·{' '}
            {view === 'review' ? queue.length : active.length}
          </span>
          <Button size="xs" variant="ghost" disabled={busy || loading} onClick={reload}>
            {loading ? '读取中…' : '刷新'}
          </Button>
        </div>
        {view === 'review' ? (
          <>
            {queue.map((s) => (
              <Button
                key={key(s)}
                disabled={busy}
                variant={s === selected ? 'secondary' : 'ghost'}
                size="sm"
                className="h-auto w-full flex-col items-start"
                onClick={() => select(key(s))}
              >
                <span className="max-w-full truncate">{s.body.title}</span>
                <span className="max-w-full truncate text-xs text-muted-foreground">
                  {label(s.hostId)} · {origin(s)}
                </span>
              </Button>
            ))}
            {feeds.map((f) => (
              <div key={f.hostId} className="space-y-1">
                {f.error && (
                  <p role="alert" className="break-words text-xs text-muted-foreground">
                    {label(f.hostId)} · {f.error}
                  </p>
                )}
                {f.inbox?.manual.map((row) => {
                  const b = bots.find((v) => v.hostId === f.hostId && v.id === row.botId)
                  const repo = repos.find(
                    (r) => getRepoExecutionHostId(r) === f.hostId && r.id === b?.teamRepoId
                  )
                  if (!b || !repo) {
                    return null
                  }
                  return (
                    <Button
                      size="sm"
                      className="w-full justify-start"
                      key={b.id}
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        appStoreActions.openProjectResources({
                          hostId: f.hostId,
                          repoId: repo.id,
                          id: getRepoMainWorktreeId(repo),
                          path: repo.path,
                          sourceBotId: b.id
                        })
                      }
                    >
                      <span className="truncate">
                        {b.name} · 项目草稿 {row.count} ↗
                      </span>
                    </Button>
                  )
                })}
              </div>
            ))}
          </>
        ) : (
          <>
            {view === 'releases' && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                className="w-full"
                onClick={() => pick(' ')}
              >
                新建角色能力包
              </Button>
            )}
            {active.map((p) => (
              <Button
                key={p.role}
                disabled={busy}
                variant={p === pack ? 'secondary' : 'ghost'}
                size="sm"
                className="w-full justify-start"
                onClick={() => pick(p.role)}
              >
                <span className="truncate">
                  {p.role} · v{p.version}
                </span>
              </Button>
            ))}
          </>
        )}
      </aside>
      <section className="min-w-0 flex-1 overflow-auto p-5 scrollbar-sleek">
        <div className="mx-auto max-w-3xl space-y-4">
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          {view === 'review' &&
            (!selected ? (
              <p className="text-muted-foreground">
                最近没有研究候选。可在项目团队指定知识整理人并开启自动收集，或从任务结果手动送审。
              </p>
            ) : (
              <>
                <div className="space-y-1">
                  <h2 className="text-base font-semibold">
                    {kinds[selected.body.kind]} · {selected.body.title}
                  </h2>
                  <p className="break-words text-xs text-muted-foreground">
                    {label(selected.hostId)} / {origin(selected)} ·{' '}
                    {bots.find((b) => b.hostId === selected.hostId && b.id === selected.botId)
                      ?.name ?? selected.botId}{' '}
                    · {new Date(selected.at).toLocaleString()}
                  </p>
                  <details>
                    <summary className="cursor-pointer text-xs text-muted-foreground">
                      来源与证据
                    </summary>
                    <p className="break-words text-xs">
                      {selected.body.source} · 房间 {selected.groupId} · 消息 {selected.messageId}
                    </p>
                    <p className="whitespace-pre-wrap break-words">{selected.body.content}</p>
                  </details>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void handle(selected, 'private')}
                  >
                    原文仅存到项目共享资源
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => void handle(selected, 'rejected')}
                  >
                    拒绝并丢弃
                  </Button>
                </div>
                <RoleEditor
                  key={key(selected)}
                  initial={selected.body}
                  catalog={catalog}
                  busy={busy || loading || !!error}
                  lock={lock}
                  saved={async () => {
                    await finish(selected, 'published')
                  }}
                />
              </>
            ))}
          {view === 'releases' && (
            <RoleEditor
              key={JSON.stringify([pack?.role, pack?.version, tick])}
              pack={pack}
              catalog={catalog}
              busy={busy || loading || !!error}
              lock={lock}
              saved={async (result) => {
                pick(result.role)
                reload()
              }}
            />
          )}
          {view === 'delivery' &&
            (pack ? (
              <RoleDelivery
                key={JSON.stringify([pack.role, pack.version, tick])}
                pack={pack}
                hosts={hosts}
                label={label}
                lock={lock}
                busy={busy}
              />
            ) : (
              <p>请先在全局角色中审核发布能力包。</p>
            ))}
        </div>
      </section>
    </div>
  )
}
