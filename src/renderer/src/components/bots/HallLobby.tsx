import { useEffect, useState, useRef } from 'react'
import { MessagesSquare, Send, Play, UsersRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { callBotRpc } from '@/lib/bot-hosts'
import { createBot } from '@/lib/bot-catalog'
import { useBotGroups, refreshBotHostGroups } from '@/lib/bot-group-list'
import { callBotGroupRpc } from '@/lib/bot-group-rpc'
import type { Bot } from '../../../../shared/bot-types'
import type { Library } from '../../../../shared/bots/leader-schema'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import { getRepoIdFromWorktreeId } from '../../../../shared/worktree/id'
import { sliceAtCodeUnitLimit } from '../../../../shared/text/surrogate-safe-text-slice'
import { demoHall, demoNext } from '../../../../shared/bots/hall-demo'
import type { State } from '../../../../shared/bots/hall-state'
import { commandHall } from '../../../../shared/bots/hall-engine'
import { openCreatedBotGroup } from './bot-create-open'
import { botErrorText } from './bot-presentation'
import { useDirectory } from './organization-data'
import type { TeamTarget } from './ProjectTeamMenu'
import { HallDesk } from './HallDesk'
async function launch(target: TeamTarget, lib: Library, text: string) {
  const { hostId, id, path } = target
  const host = { hostId }
  const caps = await callBotRpc<{ teamCouncil?: boolean }>(host, 'bots.groups.list', {})
  if (!caps.teamCouncil) {
    throw new Error('请先升级项目主机上的 Orca')
  }
  const fresh = await callBotRpc<Library>(host, 'bots.project.resources', { action: 'units' })
  if (fresh.version !== lib.version) {
    throw new Error('名录已变化，请重新进入大厅')
  }
  const { bots } = await callBotRpc<{ bots: Bot[] }>(host, 'bots.list', {})
  const used = new Set(bots.map((b) => b.name.toLowerCase()))
  const ids = new Set(lib.units.flatMap((u) => u.positions.map((p) => p.botId)))
  if (ids.size > 32 || lib.units.length > 12) {
    throw new Error('单次协作最多容纳 12 组、32 人')
  }
  const parents = [...ids].map((key) => {
    const b = bots.find(
      (x) => x.id === key && !x.paused && !x.teamRepoId && !x.projectId && !x.shareViewer
    )
    if (!b) {
      throw new Error('请先检查主机成员是否可用')
    }
    return b
  })
  const botIds: string[] = []
  for (const parent of parents) {
    const base = `${sliceAtCodeUnitLimit(parent.name, 22)} · ${sliceAtCodeUnitLimit(
      path.split(/[\\/]/u).findLast(Boolean) ?? '项目',
      32
    )}`
    let name = base
    for (let i = 2; used.has(name.toLowerCase()); i++) {
      name = `${base} ${i}`
    }
    used.add(name.toLowerCase())
    const child = await createBot(hostId, {
      name,
      agent: parent.agent,
      forGroup: true,
      teamWorkspaceId: id,
      teamParentId: parent.id,
      reuseTeamMember: true
    })
    if (child.teamRepoId !== getRepoIdFromWorktreeId(id) || child.teamParentId !== parent.id) {
      throw new Error('项目成员不匹配')
    }
    botIds.push(child.id)
  }
  const { group } = await callBotGroupRpc<{ group: BotGroup }>(host, 'bots.groups.create', {
    name: `联合 · ${sliceAtCodeUnitLimit(text.replace(/\p{Cc}/gu, ' '), 50)}`,
    teamWorkspaceId: id,
    botIds,
    hallRequest: { text, version: lib.version }
  })
  if (!group.team?.hall || group.teamWorkspace?.id !== id) {
    throw new Error('请刷新项目查看协作状态')
  }
  await refreshBotHostGroups(hostId).catch(() => undefined)
  openCreatedBotGroup(group)
}
export default function HallLobby({ target }: { target: TeamTarget }) {
  const [text, type] = useState('')
  const [demo, set] = useState<State>()
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const lock = useRef(false)
  const dir = useDirectory().find((d) => d.hostId === target.hostId)
  const rooms = useBotGroups(true).filter(
    (g) => g.team?.hall && g.hostId === target.hostId && g.teamWorkspace?.id === target.id
  )
  const lib = dir?.library
  const enabled =
    !!lib?.units.length && new Set(lib.units.map((x) => x.leader)).size === lib.units.length
  useEffect(() => {
    if (!demo) {
      return
    }
    const timer = setTimeout(() => set(demoNext(demo)), 230)
    return () => clearTimeout(timer)
  }, [demo])
  async function send() {
    if (lock.current || !lib || !text.trim() || !enabled) {
      return
    }
    wait(true)
    lock.current = true
    warn('')
    try {
      await launch(target, lib, text.trim())
    } catch (e) {
      warn(botErrorText(e))
    } finally {
      wait(false)
      lock.current = false
    }
  }
  const sample = '研究 PyPTO 算子实现，并安排 AscendC 适配和兼容性验证'
  if (demo) {
    return (
      <HallDesk
        team={demo}
        close={() => set(undefined)}
        send={(c) => {
          if (c.op !== 'recover') {
            set(commandHall(demo, c))
          }
        }}
      />
    )
  }
  return (
    <section data-hall-lobby className="h-full min-w-0 flex-1 overflow-auto">
      <div className="mx-auto max-w-4xl space-y-6 px-7 py-8 text-sm">
        <header>
          <h1 className="flex items-center gap-2 text-lg font-semibold">
            <MessagesSquare className="size-5" />
            项目需求大厅
          </h1>
          <p className="mt-1 truncate text-xs text-muted-foreground">{target.path}</p>
        </header>
        <div className="space-y-3">
          <h2 className="font-medium">这次想让团队做什么？</h2>
          <div className="rounded-2xl border bg-background p-3 shadow-xs">
            <textarea
              className="min-h-28 w-full resize-y bg-transparent p-2 outline-none"
              aria-label="需求"
              maxLength={2400}
              placeholder={sample}
              value={text}
              onChange={(e) => type(e.target.value)}
            />
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                size="sm"
                variant="outline"
                data-hall-demo
                disabled={busy}
                onClick={() => set(demoHall(text.trim() || sample))}
              >
                <Play />
                模拟演练
              </Button>
              <Button
                size="sm"
                data-hall-send
                disabled={!enabled || !text.trim() || busy}
                onClick={() => void send()}
              >
                <Send />
                {busy ? '正在准备项目成员…' : '发送给各组负责人'}
              </Button>
            </div>
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            模拟使用七组示例，不调用模型、不保存。真实发送会复用或衍生本项目成员，调用各组负责人评估并协商，消耗模型额度。确认计划后才派工。
          </p>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
        </div>
        <h2 className="flex items-center gap-2 font-medium">
          <UsersRound className="size-4" />
          项目主机 · {lib?.units.length ?? 0} 支团队
        </h2>
        {!enabled && (
          <p className="text-muted-foreground">
            {dir?.error ?? '真实协作需连接主机，并在团队组织中配置独立负责人。'}
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {lib?.units.map((u) => (
            <article key={u.id} className="rounded-xl border p-4">
              <b>{u.name}</b>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">{u.area}</p>
            </article>
          ))}
        </div>
        {rooms.length > 0 && <h2 className="font-medium">近期协作</h2>}
        {rooms.map((g) => (
          <Button
            variant="ghost"
            className="block max-w-full truncate"
            key={g.id}
            onClick={() => openCreatedBotGroup(g)}
          >
            {g.name}
          </Button>
        ))}
      </div>
    </section>
  )
}
