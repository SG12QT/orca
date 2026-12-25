import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useBots, createBot } from '@/lib/bot-catalog'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import {
  entryKey,
  sameItem,
  type RolePackage,
  type RoleState
} from '../../../../shared/bots/role-package'
import { botErrorText } from './bot-presentation'
import { manage, kinds } from './role-client'
import { WorkflowImport } from './WorkflowImport'
type Props = {
  pack: RolePackage
  hosts: ExecutionHostId[]
  label: (h: ExecutionHostId) => string
  lock: (b: boolean) => void
  busy: boolean
}

export function RoleDelivery({ pack, hosts, label, busy, lock }: Props) {
  const [hostId, host] = useState<ExecutionHostId>('local')
  const [botId, pick] = useState('')
  const bots = useBots(true, 'roster').filter(
    (b) =>
      b.hostId === hostId &&
      !b.teamRepoId &&
      !b.teamParentId &&
      !b.projectId &&
      !b.shareViewer &&
      ['codex', 'opencode', 'antigravity'].includes(b.agent)
  )
  const bot = bots.find((b) => b.id === botId)
  const [creating, setup] = useState(false)
  const [agent, choose] = useState<'codex' | 'antigravity' | 'opencode'>('codex')
  const [name, rename] = useState(pack.role)
  const [model, change] = useState('')
  async function provision() {
    if (busy || !name.trim()) {
      return
    }
    lock(true)
    try {
      const created = await createBot(hostId, {
        forGroup: true,
        name: name.trim(),
        agent,
        ...(model.trim() ? { launch: { model: model.trim() } } : {})
      })
      pick(created.id)
      setup(false)
      toast.success('已创建独立实例，请核对后分发')
    } catch (e) {
      toast.error(botErrorText(e))
    } finally {
      lock(false)
    }
  }
  return (
    <>
      <div className="space-y-2">
        <h2 className="font-semibold">
          {pack.role} · v{pack.version} · {pack.items.length} 项
        </h2>
        <p className="text-muted-foreground">
          仅向选中的全局 Bot
          安装已审核版本。模型、权限、记忆、会话和项目文件保持独立。离线时保留上次安装的版本。
        </p>
      </div>
      <div className="flex flex-wrap gap-1">
        {hosts.map((h) => (
          <Button
            key={h}
            disabled={busy}
            size="sm"
            variant={h === hostId ? 'secondary' : 'ghost'}
            onClick={() => {
              host(h)
              pick('')
              setup(false)
              change('')
            }}
          >
            {label(h)}
          </Button>
        ))}
      </div>
      <div className="flex gap-2">
        <Select
          value={botId}
          disabled={busy || !bots.length}
          onValueChange={(v) => {
            pick(v)
            setup(false)
          }}
        >
          <SelectTrigger className="min-w-0 flex-1">
            <SelectValue
              placeholder={bots.length ? '选择全局 Bot' : '暂无可用实例，请确认主机连接'}
            />
          </SelectTrigger>
          <SelectContent>
            {bots.map((b) => (
              <SelectItem key={b.id} value={b.id}>
                {b.name} · {b.agent} · {b.launch?.model ?? '默认模型'}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" disabled={busy} onClick={() => setup(!creating)}>
          {creating ? '取消' : '新建实例'}
        </Button>
      </div>
      {creating ? (
        <div className="space-y-3 rounded-lg border p-4">
          <div className="flex gap-1">
            {(['codex', 'antigravity', 'opencode'] as const).map((k) => (
              <Button
                size="sm"
                key={k}
                disabled={busy}
                variant={agent === k ? 'secondary' : 'ghost'}
                onClick={() => {
                  choose(k)
                  change('')
                }}
              >
                {k === 'antigravity' ? 'AGY' : k}
              </Button>
            ))}
          </div>
          <Input
            aria-label="实例名称"
            disabled={busy}
            maxLength={64}
            value={name}
            onChange={(e) => rename(e.target.value)}
          />
          <Input
            aria-label="实例模型"
            placeholder="模型 ID（可选）"
            disabled={busy}
            maxLength={512}
            value={model}
            onChange={(e) => change(e.target.value)}
          />
          <Button disabled={busy || !name.trim()} onClick={() => void provision()}>
            在 {label(hostId)} 创建空白全局 Bot
          </Button>
        </div>
      ) : (
        bot && (
          <Installation
            key={JSON.stringify([hostId, bot.id])}
            pack={pack}
            hostId={hostId}
            botId={bot.id}
            destination={`${label(hostId)} / ${bot.name}`}
            busy={busy}
            lock={lock}
          />
        )
      )}
    </>
  )
}

type Target = Pick<Props, 'pack' | 'busy' | 'lock'> & {
  botId: string
  hostId: ExecutionHostId
  destination: string
}
function Installation({ hostId, botId, pack, busy, lock, destination }: Target) {
  const [state, set] = useState<RoleState>()
  const [error, fail] = useState('')
  const [reviewed, confirm] = useState(false)
  const [version, pick] = useState<number>()
  const [tick, reload] = useState(0)
  useEffect(() => {
    let live = true
    void manage<RoleState>(hostId, { op: 'status', botId })
      .then((r) => {
        if (live) {
          set(r)
        }
      })
      .catch((e: unknown) => {
        if (live) {
          fail(botErrorText(e))
        }
      })
    return () => {
      live = false
    }
  }, [hostId, botId, tick])
  async function apply() {
    if (!state || busy || !reviewed) {
      return
    }
    lock(true)
    confirm(false)
    fail('')
    const target = { botId, reviewed: true as const, base: state.version }
    try {
      const next = await manage<RoleState>(
        hostId,
        version === undefined
          ? { op: 'install', ...target, pack }
          : { op: 'restore', ...target, version }
      )
      set(next)
      pick(undefined)
      toast.success('已保存实例版本，下一轮会话生效')
    } catch (e) {
      fail(botErrorText(e))
    } finally {
      lock(false)
    }
  }
  const missing = pack.requires.filter((v) => !state?.supported.includes(v))
  const current = state?.items ?? []
  const installed = current.filter((row) => state?.managed.includes(entryKey(row)))
  const matches =
    state?.role === pack.role &&
    pack.version === state.installed &&
    installed.length === pack.items.length &&
    pack.items.every((i) => installed.some((v) => sameItem(v, i)))
  const next =
    version === undefined
      ? pack.items
      : (state?.history.find((h) => h.version === version)?.items ?? [])
  const removed = (version === undefined ? installed : current).filter(
    (row) => !next.some((v) => entryKey(v) === entryKey(row))
  )
  const conflict =
    version === undefined &&
    state &&
    ((state.role && state.role !== pack.role) ||
      current.some(
        (i) => !state.managed.includes(entryKey(i)) && next.some((v) => entryKey(i) === entryKey(v))
      ))
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          {destination} ·{' '}
          {state
            ? `实例 v${state.version} · ${state.role ?? '未绑定'} ${state.installed ? `v${state.installed}` : ''}`
            : '正在检查'}
        </span>
        <Button
          size="xs"
          variant="outline"
          disabled={busy}
          onClick={() => {
            set(undefined)
            pick(undefined)
            confirm(false)
            fail('')
            reload((v) => v + 1)
          }}
        >
          重新检查
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {state && (
        <>
          <p className="text-xs text-muted-foreground">
            检测结果 · {state.supported.join(' / ')} · 仅检查文件和设备是否可见
          </p>
          <Select
            value={version === undefined ? 'new' : String(version)}
            disabled={busy}
            onValueChange={(v) => {
              confirm(false)
              pick(v === 'new' ? undefined : Number(v))
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="new">分发全局版本 v{pack.version}</SelectItem>
              {state.history
                .filter((h) => h.version !== state.version)
                .toReversed()
                .map((h) => (
                  <SelectItem key={h.version} value={String(h.version)}>
                    恢复实例 v{h.version} · {h.reason}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          {version === undefined && missing.length > 0 && (
            <p className="text-destructive">缺少依赖 · {missing.join(' / ')}</p>
          )}
          {conflict && (
            <p className="text-destructive">目标已绑定其他角色或存在同名本地能力，已阻止覆盖。</p>
          )}
          {next.map((row) => {
            const old = current.find((v) => entryKey(v) === entryKey(row))
            return (
              <details className="rounded-md border p-3" key={entryKey(row)}>
                <summary className="cursor-pointer">
                  {old ? (sameItem(row, old) ? '保留' : '更新') : '新增'} · {kinds[row.kind]} ·{' '}
                  {row.title}
                </summary>
                {old && !sameItem(row, old) && (
                  <p className="whitespace-pre-wrap break-words text-muted-foreground">
                    {old.content}
                  </p>
                )}
                <p className="whitespace-pre-wrap break-words">{row.content}</p>
                <p className="text-muted-foreground">{row.source}</p>
              </details>
            )
          })}
          {removed.map((r) => (
            <p key={entryKey(r)}>移除 · {r.title}</p>
          ))}
          {matches && version === undefined ? (
            <p>已是最新版本</p>
          ) : (
            <>
              <Label className="flex items-center gap-2">
                <Checkbox
                  disabled={busy}
                  checked={reviewed}
                  onCheckedChange={(on) => confirm(on === true)}
                />
                确认上述变更及目标 · {destination}
              </Label>
              <Button
                disabled={
                  !reviewed || busy || !!conflict || (version === undefined && !!missing.length)
                }
                onClick={() => void apply()}
              >
                {version === undefined ? '确认分发到此实例' : '确认恢复历史版本'}
              </Button>
            </>
          )}
          {current
            .filter((item) => item.kind === 'workflow')
            .map((item) => (
              <WorkflowImport key={entryKey(item)} hostId={hostId} botId={botId} item={item} />
            ))}
        </>
      )}
    </>
  )
}
