import { supportsUnit, taskRole } from '../../../../shared/bots/team-routing'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { callBotGroupRpc } from '@/lib/bot-group-rpc'
import { refreshBotHostGroups } from '@/lib/bot-group-list'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import type { Unit } from '../../../../shared/bots/leader-schema'
import { openCreatedBotGroup } from './bot-create-open'
import { botErrorText } from './bot-presentation'
import { taskLabel, type Pulse } from './team-graph-data'
import { project } from './use-studio-pulse'

export function OrganizationWork({
  teams,
  unit,
  bots,
  refresh
}: {
  teams: Pulse[]
  unit: Unit
  bots: readonly Bot[]
  refresh: () => void
}) {
  const [busy, wait] = useState(false)
  const [error, tell] = useState('')
  const [filter, choose] = useState('全部')
  const tasks = teams.flatMap((p) =>
    (p.group.team?.tasks ?? [])
      .filter(
        (t) =>
          !t.superseded && (p.group.team?.office?.unitId === unit.id || supportsUnit(t, unit.id))
      )
      .map((t) => ({ t, p }))
  )
  const counts = unit.positions.map((pos) => {
    const jobs = tasks.filter(({ t }) =>
      bots.some((b) => b.id === t.botId && b.teamParentId === pos.botId)
    )
    return {
      pos,
      running: jobs.filter(({ t }) => t.status === 'running').length,
      pending: jobs.filter(({ t }) => t.status === 'waiting' || t.status === 'draft').length
    }
  })
  async function control(g: BotGroup) {
    wait(true)
    tell('')
    try {
      const command = g.team?.office?.paused ? 'resume' : 'pause'
      await callBotGroupRpc<{ group: BotGroup }>(g, 'bots.groups.update', {
        groupId: g.id,
        revision: g.revision,
        teamAction: { kind: 'leader', input: { op: 'control', command } }
      })
      await refreshBotHostGroups(g.hostId)
      refresh()
    } catch (e) {
      tell(botErrorText(e))
    } finally {
      wait(false)
    }
  }
  return (
    <div className="space-y-4 text-sm">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
        {counts.map(({ pos, running, pending }) => (
          <div key={pos.botId} className="rounded-lg border p-3">
            <div className="truncate font-medium">{pos.role}</div>
            <span className={running ? 'text-foreground' : 'text-muted-foreground'}>
              {running} 执行中 · {pending} 待处理
            </span>
            {running > 1 && <div className="text-amber-600">多任务并行</div>}
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        统计关联项目的任务。暂停会阻止后续派发，已运行的任务会继续。各项目独立控制并行上限。
      </p>
      <div className="flex flex-wrap gap-1">
        {['全部', '执行中', '待验收', '失败', '已暂停', '已完成'].map((label) => (
          <Button
            key={label}
            size="xs"
            variant={filter === label ? 'secondary' : 'ghost'}
            onClick={() => choose(label)}
          >
            {label}
          </Button>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {!teams.length && <p>暂无关联项目</p>}
      {teams.map((p) => {
        const g = p.group
        const office = g.team?.office
        const guest = office?.unitId !== unit.id
        const matches = tasks.filter(
          (row) => row.p === p && (filter === '全部' || taskLabel(row.t) === filter)
        )
        if (filter !== '全部' && !matches.length && !(filter === '已暂停' && office?.paused)) {
          return null
        }
        return (
          <div className="space-y-2 border-t py-3" key={g.id}>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="link"
                className="max-w-full px-0"
                onClick={() => openCreatedBotGroup(g)}
              >
                <span className="truncate">
                  {guest ? '协作 · ' : ''}
                  {project(p)} · {g.name}
                </span>
              </Button>
              <span className="text-xs text-muted-foreground">
                {office?.paused ? '已暂停' : office?.active ? '处理中' : '空闲'} · 并行上限{' '}
                {g.team?.parallelism ?? 1}
              </span>
              {!guest && office?.active && (
                <Button
                  variant="outline"
                  size="xs"
                  className="ml-auto"
                  disabled={busy}
                  onClick={() => void control(g)}
                >
                  {office.paused ? '恢复派发' : '暂停派发'}
                </Button>
              )}
            </div>
            {matches.map(({ t }, i) => (
              <div key={i} className="flex items-center gap-3 text-xs">
                <span className="text-muted-foreground">{taskLabel(t)}</span>
                <span>
                  {taskRole(t, g.team?.seats.find((s) => s.botId === t.botId)?.role ?? '成员')}
                </span>
                <span className="truncate">{t.title}</span>
              </div>
            ))}
          </div>
        )
      })}
    </div>
  )
}
