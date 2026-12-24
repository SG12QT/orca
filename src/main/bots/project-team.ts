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
  } else if (action.kind === 'create') {
    groups.store.room(group.id, action.draft.threadId)
  }
  const next: BotGroup = {
    ...group,
    revision: group.revision + 1,
    team:
      action.kind === 'configure'
        ? {
            ...action.config,
            tasks: tasks.map((t) => (t.status === 'waiting' ? { ...t, status: 'draft' } : t))
          }
        : { ...team, tasks: changeTasks(team, action) }
  }

  groups.store.put(next)
  groups.changed()
  if (action.kind !== 'configure') {
    scheduleTeam(groups, group.id)
  }
  return next
}
