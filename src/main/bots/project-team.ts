import { applyFlow, isFlowAction } from '../../shared/bots/team-workflow'
import { randomUUID } from 'node:crypto'
import { changeTasks } from '../../shared/bots/project-team-tasks'
import { scheduleTeam } from './project-team-scheduler'
import type { Bot } from '../../shared/bot-types'
import type { BotGroup } from '../../shared/bots/bot-group'
import { checkConfig, type TeamAction } from '../../shared/bots/project-team'
import type { BotGroupRuntime } from './bot-group-runtime'

export function updateProjectTeam(
  groups: BotGroupRuntime,
  group: BotGroup,
  bots: Bot[],
  action: TeamAction
): BotGroup {
  if (!group.teamWorkspace) {
    throw new Error('仅项目聊天室支持团队配置')
  }
  const team = group.team ?? { mode: 'discussion', seats: [] }
  const tasks = team.tasks ?? []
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
