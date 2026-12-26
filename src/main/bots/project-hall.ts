import type { Bot } from '../../shared/bot-types'
import type { BotGroup } from '../../shared/bots/bot-group'
import type { Unit } from '../../shared/bots/leader-schema'
import { createHall } from '../../shared/bots/hall-state'
import { checkConfig } from '../../shared/bots/project-team'
import { getRepoIdFromWorktreeId } from '../../shared/worktree/id'
import type { BotGroupRuntime } from './bot-group-runtime'
import { teamUnits } from './team-units'

export function experience(groups: BotGroup[], id: string) {
  let accepted = 0,
    firstPass = 0,
    ms = 0,
    tokens = 0,
    metered = 0,
    load = 0
  for (const g of groups) {
    const h = g.team?.hall
    const tasks = g.team?.tasks?.filter((t) => t.hallStep?.unitId === id) ?? []
    if (g.team?.office?.unitId === id && g.team.office.active) {
      load++
    }
    if (!h || !tasks.length) {
      continue
    }
    if (tasks.some((t) => !t.superseded && ['running', 'waiting', 'verify'].includes(t.status))) {
      load++
    }
    if (!h.closed || !h.orders?.some((o) => h.teams[o.team - 1]?.id === id)) {
      continue
    }
    accepted++
    if (!tasks.some((t) => t.replaces || (t.attempt ?? 0) > 1)) {
      firstPass++
    }
    for (const t of tasks) {
      const step = t.hallStep!
      if (step.started && step.ended) {
        ms += Math.max(0, step.ended - step.started)
      }
    }
    if (tasks.every((t) => t.hallStep?.tokens != null)) {
      metered++
      tokens += tasks.reduce((n, t) => n + t.hallStep!.tokens!, 0)
    }
  }
  return {
    accepted,
    firstPass,
    ms: Math.round(ms / (accepted || 1)),
    tokens: metered ? Math.round(tokens / metered) : undefined,
    load
  }
}

export function assemble(
  units: Unit[],
  bots: Bot[],
  repo: string,
  text: string,
  history: BotGroup[]
) {
  const children = new Map(bots.map((b) => [b.teamParentId, b]))
  function resolve(id: string) {
    const b = children.get(id)
    if (!b || b.teamRepoId !== repo || b.paused) {
      throw new Error('项目成员不匹配或已暂停')
    }
    return b.id
  }
  const teams = units.map((u) => {
    if (!u.id) {
      throw new Error('未保存的团队')
    }
    return {
      id: u.id,
      name: u.name,
      area: u.area,
      lead: resolve(u.leader),
      staff: u.positions
        .filter((p) => p.botId !== u.leader)
        .map((p) => ({ botId: resolve(p.botId), role: p.role, executor: !!p.executor })),
      ...experience(history, u.id)
    }
  })
  const team = createHall(text, teams)
  checkConfig(team, bots)
  return team
}
export async function beginHall(
  groups: BotGroupRuntime,
  r: { text: string; version: number },
  bots: Bot[],
  workspace?: string
) {
  const lib = await teamUnits({ action: 'units' })
  if (!workspace || lib.version !== r.version) {
    throw new Error('请重新打开项目需求大厅，团队已更新')
  }
  return assemble(
    lib.units,
    bots,
    getRepoIdFromWorktreeId(workspace),
    r.text,
    groups.store.list({ strict: true })
  )
}
