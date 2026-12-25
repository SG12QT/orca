import { notifyDirectory } from './organization-data'
import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectValue,
  SelectItem
} from '@/components/ui/select'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import type { Unit, Library, Order } from '../../../../shared/bots/leader-schema'
import { callBotRpc } from '@/lib/bot-hosts'
import { botErrorText } from './bot-presentation'
import { BotAvatar } from './BotAvatar'

export function TeamUnitEditor({
  bots,
  group,
  bind,
  busy
}: {
  bots: Bot[]
  group: BotGroup
  bind: (input: Order) => void
  busy: boolean
}) {
  const team = group.team,
    office = team?.office
  const [name, setName] = useState(office?.name ?? 'AscendC 算子研发组')
  const [area, setArea] = useState(office?.area ?? '算子分析、设计、开发、测试与审查')
  const [leader, choose] = useState(
    office?.leader ?? bots.find((b) => /负责人/.test(b.name))?.id ?? bots[0]?.id ?? ''
  )
  const [roles, edit] = useState<Record<string, string>>({})
  const [workers, grant] = useState(
    office ? (team?.seats.filter((a) => a.access === 'work').map((a) => a.botId) ?? []) : []
  )
  const [parallel, limit] = useState(team?.parallelism ?? 2)
  const [policy, review] = useState(office?.policy ?? 'select')
  const [lib, show] = useState<Library>()
  const [message, tell] = useState('')
  const [writing, wait] = useState(false)
  const { id, hostId } = group
  useEffect(() => {
    let alive = true
    void callBotRpc<Library>({ hostId }, 'bots.project.resources', { action: 'units' })
      .then((r) => {
        if (alive) {
          show(r)
        }
      })
      .catch((e) => {
        if (alive) {
          tell(botErrorText(e))
        }
      })
    return () => {
      alive = false
    }
  }, [id, hostId])
  const current = (b: Bot) =>
    roles[b.id] ??
    team?.seats.find((a) => a.botId === b.id)?.role ??
    (b.id === leader ? '团队负责人' : b.name.split(' · ')[0].slice(0, 48))
  const positions = bots.map((b) => ({ botId: b.id, role: current(b) }))
  const unit = { name: name.trim(), area: area.trim(), leader, positions }
  const root = (id: string) => bots.find((b) => b.id === id)?.teamParentId ?? id
  function load(u: Unit) {
    const match = (n: string) => bots.find((b) => root(b.id) === n)
    if (u.positions.length !== bots.length || u.positions.some((p) => !match(p.botId))) {
      tell('成员不匹配。请从新建讨论选择此研发组，或先调整项目成员。')
      return
    }
    setName(u.name)
    setArea(u.area)
    choose(match(u.leader)!.id)
    edit(Object.fromEntries(u.positions.map((p) => [match(p.botId)!.id, p.role])))
    grant([])
    tell('已载入名录，项目执行权限需要单独确认。')
  }
  async function save(op: Unit | { remove: string }) {
    if (!lib) {
      return
    }
    wait(true)
    try {
      show(
        await callBotRpc<Library>(group, 'bots.project.resources', {
          action: 'units',
          change: { version: lib.version, operation: op }
        })
      )
      notifyDirectory()
      tell('已更新本机或项目主机上的团队名录，现有项目分工保持不变。')
    } catch (e) {
      tell(botErrorText(e))
    } finally {
      wait(false)
    }
  }
  const valid =
    unit.name &&
    unit.area &&
    bots.length >= 2 &&
    group.members.length === bots.length &&
    bots.some((b) => b.id === leader) &&
    positions.every((p) => p.role.trim())
  return (
    <div data-unit-editor className="mx-auto max-w-3xl space-y-5 py-3 text-sm">
      <header>
        <h2 className="text-lg font-semibold">研发组与岗位</h2>
        <p className="text-muted-foreground">
          复用当前主机的团队。绑定后只与负责人对话，首次派工前由你确认。跨主机的访客仅参与讨论。
        </p>
      </header>
      {!!lib?.units.length && (
        <div className="flex flex-wrap gap-2">
          {lib.units.map((u) => (
            <Button key={u.name} variant="outline" size="sm" onClick={() => load(u)}>
              {u.name} · {u.positions.length} 人
            </Button>
          ))}
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          研发组名称
          <Input maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          专业方向
          <Input maxLength={200} value={area} onChange={(e) => setArea(e.target.value)} />
        </label>
      </div>
      <div className="divide-y rounded-xl border">
        {bots.map((b) => (
          <div key={b.id} className="flex flex-wrap items-center gap-3 p-3">
            <BotAvatar bot={b} size="small" />
            <div className="min-w-28 flex-1">
              <strong>{b.name}</strong>
              <p className="text-xs text-muted-foreground">{b.agent}</p>
            </div>
            <Input
              aria-label={`${b.name} 岗位`}
              className="w-40"
              value={current(b)}
              maxLength={48}
              onChange={(e) => edit({ ...roles, [b.id]: e.target.value })}
            />
            <label className="flex items-center gap-1">
              <input type="radio" checked={leader === b.id} onChange={() => choose(b.id)} />
              负责人
            </label>
            <label className="flex items-center gap-1">
              <Checkbox
                checked={leader !== b.id && workers.includes(b.id)}
                disabled={leader === b.id}
                onCheckedChange={(v) =>
                  grant(v ? [...workers, b.id] : workers.filter((x) => x !== b.id))
                }
              />
              允许执行
            </label>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        默认只分析和审查。允许执行的成员可按任务修改文件和运行命令，审批设为询问。负责人仅规划和汇总。
      </p>
      <div className="flex flex-wrap items-center gap-3">
        审查策略
        <Select value={policy} onValueChange={(v) => review(v as typeof policy)}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="select">按计划选择节点</SelectItem>
            <SelectItem value="all">逐项审查</SelectItem>
            <SelectItem value="none">自主执行</SelectItem>
          </SelectContent>
        </Select>
        并行上限
        <Select value={String(parallel)} onValueChange={(v) => limit(Number(v))}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {[1, 2, 3, 4].map((n) => (
              <SelectItem key={n} value={String(n)}>
                {n} 人
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={!valid || busy || !!office?.active}
          onClick={() => bind({ op: 'bind', unit, workers, policy, parallelism: parallel })}
        >
          保存项目分工
        </Button>
        <Button
          disabled={!valid || !lib || writing || lib.units.some((u) => u.name === unit.name)}
          variant="outline"
          onClick={() =>
            void save({
              ...unit,
              leader: root(leader),
              positions: positions.map((p) => ({ ...p, botId: root(p.botId) }))
            })
          }
        >
          {lib?.units.some((u) => u.name === unit.name) ? '请到组织管理编辑团队' : '另存到团队名录'}
        </Button>
      </div>
      <p role="status" className="text-xs text-muted-foreground">
        {message ||
          (office?.active
            ? '当前计划结束后可更新分工。'
            : '名录只保存方向、成员与岗位。跨项目复用需要对应的全局 Bot。')}
      </p>
    </div>
  )
}
