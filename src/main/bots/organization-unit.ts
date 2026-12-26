import type { BotGroup } from '../../shared/bots/bot-group'
import { resolvePartners, type Request } from '../../shared/bots/team-routing'
import { randomUUID } from 'node:crypto'
import type { Bot } from '../../shared/bot-types'
import { getRepoIdFromWorktreeId } from '../../shared/worktree/id'
import type { Library, Unit } from '../../shared/bots/leader-schema'
import { commandTeam } from '../../shared/bots/leader-engine'
import { checkConfig, type ProjectTeam } from '../../shared/bots/project-team'
import { teamUnits } from './team-units'

type Staff = Pick<Bot, 'id' | 'teamRepoId' | 'teamParentId' | 'agent'>
export function projectUnit(
  catalog: Library,
  ref: { id: string; version: number; execute: boolean },
  bots: Staff[],
  repo: string
): ProjectTeam {
  const u = catalog.units.find((v) => v.id === ref.id)
  if (!u || catalog.version !== ref.version) {
    throw new Error('团队已更新，请重新打开项目团队')
  }
  const map = new Map(bots.map((b) => [b.teamParentId, b]))
  if (bots.length !== u.positions.length || map.size !== bots.length) {
    throw new Error('团队成员与名录不一致')
  }
  const positions = u.positions.map(({ botId, role }) => {
    const b = map.get(botId)
    if (!b || b.teamRepoId !== repo) {
      throw new Error('仅可关联当前项目对应的衍生成员')
    }
    return { botId: b.id, role }
  })
  const leader = map.get(u.leader)!.id
  const workers = ref.execute
    ? u.positions.filter((p) => p.executor && p.botId !== u.leader).map((p) => map.get(p.botId)!.id)
    : []
  const team = commandTeam(
    { seats: [], mode: 'discussion' },
    {
      op: 'bind',
      unit: { name: u.name, area: u.area, positions, leader },
      workers,
      policy: u.policy ?? 'select',
      parallelism: u.parallelism ?? 2
    },
    randomUUID
  )
  checkConfig(team, bots)
  team.office!.unitId = u.id
  return team
}
export async function bindUnit(
  ref: { id: string; version: number; execute: boolean } | undefined,
  bots: Staff[],
  workspace?: string
) {
  if (!ref) {
    return undefined
  }
  if (!workspace) {
    throw new Error('请选择团队工作的项目')
  }
  return projectUnit(
    await teamUnits({ action: 'units' }),
    ref,
    bots,
    getRepoIdFromWorktreeId(workspace)
  )
}

export function scopedProfile(unit: Unit | undefined, bot: Staff, repo: string) {
  if (!unit || !bot.teamParentId || bot.teamRepoId !== repo) {
    return undefined
  }
  const p = unit.positions.find((x) => x.botId === bot.teamParentId)
  if (!p) {
    return undefined
  }
  return {
    name: unit.name,
    area: unit.area,
    role: p.role,
    duty: p.duty,
    teamMemory: unit.memory,
    memberMemory: p.memory,
    skills: unit.skills
  }
}
export async function inheritedUnit(
  team: ProjectTeam | undefined,
  bot: Staff | undefined,
  repo: string,
  taskId?: number
) {
  if (team?.pm && bot) {
    const job = team.tasks?.find((t) => t.id === taskId && t.botId === bot.id)
    const area = job && team.pm.plan.steps[job.pmIndex!]?.area
    const key =
      area &&
      {
        故障诊断: '定位',
        独立审查: '审查',
        测试验证: '测试',
        性能优化: '性能',
        知识沉淀: '知识',
        'AI 工程': 'AI',
        PyPTO: 'PyPTO',
        AscendC: 'AscendC'
      }[area]
    if (!key) {
      return undefined
    }
    const { units } = await teamUnits({ action: 'units' })
    const u = units.find(
      (x) => x.name.includes(key) && x.positions.some((y) => y.botId === bot.teamParentId)
    )
    const profile = scopedProfile(u, bot, repo)
    return (
      profile && {
        name: profile.name,
        area: profile.area,
        role: profile.role,
        duty: profile.duty,
        skills: profile.skills
      }
    )
  }
  const partner = team?.tasks?.find((t) => t.id === taskId && t.botId === bot?.id)?.directive
    ?.partner
  const step = team?.tasks?.find((t) => t.id === taskId && t.botId === bot?.id)?.hallStep
  const id = step?.unitId ?? partner?.unitId ?? team?.office?.unitId
  if (!id || !bot || !team?.seats.some((s) => s.botId === bot.id)) {
    return undefined
  }
  const { units } = await teamUnits({ action: 'units' })
  const profile = scopedProfile(
    units.find((u) => u.id === id),
    bot,
    repo
  )
  if (step) {
    const live = units.find((u) => u.id === id)
    const role = live?.positions.find((p) => p.botId === bot.teamParentId)
    if (
      !profile ||
      !role ||
      (step.kind === 'job'
        ? live?.leader === bot.teamParentId || (step.write && !role.executor)
        : live?.leader !== bot.teamParentId)
    ) {
      throw new Error('团队岗位已变化，暂停派发')
    }
    if ((team.hall?.teams.filter((u) => u.staff.some((p) => p.botId === bot.id)).length ?? 0) > 1) {
      return { ...profile, teamMemory: undefined, memberMemory: undefined }
    }
  }
  if (!partner) {
    return profile
  }
  if (
    !profile ||
    partner.botId !== bot.id ||
    partner.parentId !== bot.teamParentId ||
    profile.role !== partner.role ||
    profile.name !== partner.name
  ) {
    throw new Error('协作岗位已失效，请取消并重新规划')
  }
  // Guest advice uses the invited role and shared instructions, never another team's private notes.
  return {
    name: profile.name,
    area: profile.area,
    role: profile.role,
    duty: profile.duty,
    skills: profile.skills
  }
}

export async function invitedStaff(group: BotGroup, bots: Bot[], req: Request) {
  if (!group.team || !group.teamWorkspace) {
    throw new Error('仅已关联团队的项目支持跨组协作')
  }
  return resolvePartners(
    group.team,
    await teamUnits({ action: 'units' }),
    req,
    bots,
    getRepoIdFromWorktreeId(group.teamWorkspace.id)
  )
}
