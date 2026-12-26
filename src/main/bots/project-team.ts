import { commandPm } from '../../shared/bots/pm-engine'
import { checkDispatch, busyWriter } from './pm-notebook'
import { recoverBid } from './hall-recovery'
import { commandHall } from '../../shared/bots/hall-engine'
import { invitedStaff } from './organization-unit'
import type { Partner } from '../../shared/bots/leader-schema'
import { commandTeam } from '../../shared/bots/leader-engine'
import { applyFlow, isFlowAction } from '../../shared/bots/team-workflow'
import { randomUUID } from 'node:crypto'
import { changeTasks } from '../../shared/bots/project-team-tasks'
import { scheduleTeam } from './project-team-scheduler'
import type { Bot } from '../../shared/bot-types'
import type { BotGroup } from '../../shared/bots/bot-group'
import { checkConfig, type TeamAction } from '../../shared/bots/project-team'
import type { BotGroupRuntime } from './bot-group-runtime'

export async function updateProjectTeam(
  groups: BotGroupRuntime,
  group: BotGroup,
  bots: Bot[],
  action: TeamAction
) {
  const req =
    action.kind === 'leader' && action.input.op === 'say' ? action.input.invite : undefined
  const partners = req ? await invitedStaff(group, bots, req) : []
  if (req && (!groups.ownsDatabase() || groups.store.get(group.id).revision !== group.revision)) {
    throw new Error('项目讨论已更新，请刷新')
  }
  return applyAction(groups, group, bots, action, partners)
}
function applyAction(
  groups: BotGroupRuntime,
  group: BotGroup,
  bots: Bot[],
  action: TeamAction,
  partners: Partner[] = []
): BotGroup {
  if (!group.teamWorkspace) {
    throw new Error('仅项目聊天室支持团队配置')
  }
  const team = group.team ?? { mode: 'discussion', seats: [] }
  if (action.kind === 'pm' || team.pm) {
    if (action.kind !== 'pm' || !team.pm) {
      throw new Error('请从项目经理操作')
    }
    const result = commandPm(team, action.input)
    if (result.pm.phase === 'working' && result.pm.writes && action.input.op !== 'pause') {
      checkDispatch(groups, group.teamWorkspace.id, result.pm.plan.id, true, group.id)
    }
    checkConfig(result, bots)
    const next = { ...group, revision: group.revision + 1, team: result }
    groups.store.put(next)
    groups.changed(group.id)
    scheduleTeam(groups, group.id)
    return next
  }
  if (action.kind === 'hall' || team.hall) {
    if (action.kind !== 'hall' || !team.hall) {
      throw new Error('请从联合会议操作')
    }
    const result =
      action.input.op === 'recover'
        ? recoverBid(groups, group, action.input.task)
        : commandHall(team, action.input)
    if (
      result.hall.authorized &&
      result.hall.phase === 'working' &&
      ['start', 'redo', 'resume', 'retry'].includes(action.input.op) &&
      groups.store
        .list({ strict: true })
        .some(
          (g) =>
            g.id !== group.id && g.teamWorkspace?.id === group.teamWorkspace?.id && busyWriter(g)
        )
    ) {
      throw new Error('当前工作区已有联合计划在执行写操作')
    }
    checkConfig(result, bots)
    const next = { ...group, revision: group.revision + 1, team: result }
    groups.store.put(next)
    groups.changed(group.id)
    scheduleTeam(groups, group.id)
    return next
  }
  const tasks = team.tasks ?? []
  if (action.kind === 'leader') {
    if (action.input.op === 'say') {
      groups.store.room(group.id, action.input.threadId)
    }
    const result = commandTeam(team, action.input, randomUUID, partners)
    if (action.input.op === 'bind' && result.office) {
      const chosen = action.input.unit.id
      if (chosen && chosen !== team.office?.unitId) {
        throw new Error('请从项目新建讨论关联团队')
      }
      result.office.unitId = team.office?.unitId
    }
    checkConfig(result, bots)
    const next = { ...group, revision: group.revision + 1, team: result }
    groups.store.put(next)
    groups.changed(group.id)
    if (action.input.op !== 'bind') {
      scheduleTeam(groups, group.id)
    }
    return next
  }
  if (team.office?.active) {
    throw new Error('当前执行由负责人调度，请在负责人对话中操作')
  }
  if (action.kind === 'configure' && team.office) {
    throw new Error('请在负责人页面配置团队岗位和权限')
  }
  if (
    tasks.some((t) => t.directive) &&
    (action.kind === 'clear' ||
      (action.kind === 'start' && !action.id) ||
      ('id' in action && tasks.some((t) => t.directive && t.id === action.id)) ||
      ('run' in action && tasks.some((t) => t.directive && t.workflowRunId === action.run)))
  ) {
    throw new Error('请从负责人页面操作计划，保留历史产物')
  }
  if (action.kind === 'configure') {
    checkConfig(action.config, bots)
    if (tasks.some((t) => t.status === 'running')) {
      throw new Error('请等待当前任务结束或停止它，再变更权限')
    }
  } else if (action.kind === 'create' || action.kind === 'planFlow') {
    groups.store.room(group.id, action.kind === 'create' ? action.draft.threadId : action.threadId)
  }
  const next: BotGroup = {
    ...group,
    revision: group.revision + 1,
    team:
      action.kind === 'configure'
        ? {
            ...action.config,
            workflows: team.workflows,
            tasks: tasks.map((t) =>
              t.status === 'waiting' ? { ...t, status: 'draft', paused: undefined } : t
            )
          }
        : isFlowAction(action)
          ? applyFlow(
              team,
              action,
              randomUUID,
              bots.map((bot) => bot.id)
            )
          : { ...team, tasks: changeTasks(team, action) }
  }

  const run = action.kind === 'workflow' ? randomUUID() : undefined
  const before = new Map(tasks.map((t) => [t.id, t]))
  for (const task of next.team?.tasks ?? []) {
    const old = before.get(task.id)
    if (!old) {
      task.auditId = randomUUID()
      task.workflowRunId ??= run
    }
    if (task.status === 'waiting' && old?.status !== 'waiting') {
      task.attempt = (old?.attempt ?? (old && old.status !== 'draft' ? 1 : 0)) + 1
    }
  }
  groups.store.put(next)
  groups.changed()
  if (!['configure', 'saveFlow', 'removeFlow', 'planFlow'].includes(action.kind)) {
    scheduleTeam(groups, group.id)
  }
  return next
}
