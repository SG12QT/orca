import { Recommend, rememberRequest } from './TeamCollaboration'
import { useState, useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { callBotRpc, type BotOnHost } from '@/lib/bot-hosts'
import { createBot, refreshBotHost } from '@/lib/bot-catalog'
import { refreshBotHostGroups } from '@/lib/bot-group-list'
import { stampBotGroupHost } from '@/lib/bot-group-catalog-snapshot'
import { callBotGroupRpc } from '@/lib/bot-group-rpc'
import type { Bot } from '../../../../shared/bot-types'
import type { Library, Unit } from '../../../../shared/bots/leader-schema'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import { getRepoIdFromWorktreeId } from '../../../../shared/worktree/id'
import { sliceAtCodeUnitLimit } from '../../../../shared/text/surrogate-safe-text-slice'
import { openCreatedBotGroup } from './bot-create-open'
import { botErrorText } from './bot-presentation'
import { keyOf } from './organization-data'

export function TeamUnitList({
  unitHost,
  enabled,
  saving,
  workspaceId,
  path,
  onClose,
  setSaving,
  setError
}: {
  unitHost: BotOnHost['hostId']
  enabled: boolean
  saving: boolean
  workspaceId: string
  path: string
  onClose: () => void
  setSaving: (v: boolean) => void
  setError: (v: string | null) => void
}) {
  const [lib, set] = useState<Library>()
  const [id, pick] = useState('')
  const [execute, allow] = useState(false)
  const [warning, warn] = useState('')
  const lock = useRef(false)
  const [request, describe] = useState('')
  useEffect(() => {
    if (!enabled) {
      return
    }
    let active = true
    void callBotRpc<Library>({ hostId: unitHost }, 'bots.project.resources', { action: 'units' })
      .then((data) => {
        if (active) {
          set(data)
        }
      })
      .catch((e) => {
        if (active) {
          warn(botErrorText(e))
        }
      })
    return () => {
      active = false
    }
  }, [enabled, unitHost])
  async function attach(u: Unit) {
    if (!lib || !u.id || lock.current) {
      return
    }
    lock.current = true
    setSaving(true)
    setError(null)
    const host = { hostId: unitHost }
    try {
      const { groups, teamOrganization } = await callBotRpc<{
        groups: BotGroup[]
        teamOrganization?: boolean
      }>(host, 'bots.groups.list', {})
      if (!teamOrganization) {
        throw new Error('请先更新项目主机上的 Orca')
      }
      const current = groups.find(
        (g) => g.teamWorkspace?.id === workspaceId && g.team?.office?.unitId === u.id
      )
      if (current) {
        onClose()
        const resolved = stampBotGroupHost(unitHost, current)
        rememberRequest(resolved, request)
        openCreatedBotGroup(resolved)
        return
      }
      const fresh = await callBotRpc<Library>(host, 'bots.project.resources', { action: 'units' })
      if (lib.version !== fresh.version) {
        throw new Error('团队配置已变更，请重新打开')
      }
      const { bots } = await callBotRpc<{ bots: Bot[] }>(host, 'bots.list', {})
      const used = new Set(bots.map((b) => b.name.toLowerCase()))
      const parents = u.positions.map((p) => {
        const parent = bots.find(
          (b) => b.id === p.botId && !b.teamRepoId && !b.projectId && !b.shareViewer
        )
        if (!parent) {
          throw new Error('团队成员不可用，请检查组织配置')
        }
        return parent
      })
      const botIds: string[] = []
      for (const parent of parents) {
        const suffix = sliceAtCodeUnitLimit(path.split(/[\\/]/).findLast(Boolean) ?? '项目', 32)
        const base = `${sliceAtCodeUnitLimit(parent.name, 22)} · ${suffix}`
        let name = base
        for (let i = 2; used.has(name.toLowerCase()); i++) {
          name = `${base} ${i}`
        }
        used.add(name.toLowerCase())
        const child = await createBot(unitHost, {
          name,
          agent: parent.agent,
          forGroup: true,
          teamWorkspaceId: workspaceId,
          teamParentId: parent.id,
          reuseTeamMember: true
        })
        if (
          child.teamRepoId !== getRepoIdFromWorktreeId(workspaceId) ||
          child.teamParentId !== parent.id
        ) {
          throw new Error('项目成员不匹配，已停止关联')
        }
        botIds.push(child.id)
      }
      const { group } = await callBotGroupRpc<{ group: BotGroup }>(host, 'bots.groups.create', {
        name: sliceAtCodeUnitLimit(u.name, 64),
        teamWorkspaceId: workspaceId,
        botIds,
        unitRef: { id: u.id, version: lib.version, execute }
      })
      if (group.teamWorkspace?.id !== workspaceId || group.team?.office?.unitId !== u.id) {
        throw new Error('无法确认关联，请刷新项目后检查')
      }
      await refreshBotHostGroups(unitHost).catch(() => undefined)
      onClose()
      rememberRequest(group, request)
      openCreatedBotGroup(group)
    } catch (e) {
      setError(botErrorText(e))
    } finally {
      lock.current = false
      setSaving(false)
      void refreshBotHost(unitHost).catch(() => undefined)
    }
  }
  const unit = lib?.units.find((u) => keyOf(u) === id)
  if (warning) {
    return <p className="text-xs text-muted-foreground">名录不可用 · {warning}</p>
  }
  if (!lib?.units.length) {
    return null
  }
  return (
    <div className="space-y-2">
      <div className="space-y-2 rounded-lg border bg-muted/30 p-3 text-xs">
        <Recommend
          units={lib.units}
          request={request}
          change={describe}
          disabled={saving}
          choose={(u) => {
            pick(keyOf(u))
            allow(false)
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          选择已有团队
          {lib.units.map((u) => (
            <Button
              key={keyOf(u)}
              data-unit-choice={u.name}
              size="sm"
              variant={u === unit ? 'secondary' : 'outline'}
              disabled={saving}
              onClick={() => {
                pick(u === unit ? '' : keyOf(u))
                allow(false)
              }}
            >
              {u.name}
            </Button>
          ))}
        </div>
        {unit && (
          <>
            <p>
              {unit.area} · {unit.positions.length} 人
            </p>
            <p>优先复用项目成员和已有对话。首次关联后由负责人接收消息，默认只审阅。</p>
            {!unit.id && <p>请先在组织管理中保存此团队。</p>}
            {unit.positions.some((p) => p.executor && p.botId !== unit.leader) && (
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={execute}
                  disabled={saving}
                  onChange={(e) => allow(e.target.checked)}
                />
                首次关联时允许执行岗位工作，操作仍需审批
              </label>
            )}
            <Button
              data-attach-unit
              disabled={saving || !path || !unit.id}
              size="sm"
              onClick={() => void attach(unit)}
            >
              {saving ? '关联中…' : '关联并打开'}
            </Button>
          </>
        )}
      </div>
      <p className="text-xs text-muted-foreground">或手动组建讨论</p>
    </div>
  )
}
