import type { BotGroup } from '../../shared/bots/bot-group'
import type {
  TeamContext,
  TeamContextTarget,
  ProjectContextView
} from '../../shared/bots/project-team-context'
import { getRepoIdFromWorktreeId } from '../../shared/worktree/id'
import { fenceQuotedText } from '../../shared/quoted-text-fence'
import type { BotGroupRuntime } from './bot-group-runtime'
import type { BotGroupStore } from './bot-group-store'
import { resolveTeamWorkspace } from './bot-group-workspace'
import { workspaceSkills } from './project-team-skills'

function contextKey(group: BotGroup, botId?: string) {
  if (
    !group.teamWorkspace ||
    (botId !== undefined && !group.members.some((m) => m.botId === botId))
  ) {
    throw new Error('仅限当前项目及其成员')
  }
  return getRepoIdFromWorktreeId(group.teamWorkspace.id)
}

export async function editProjectContext(
  groups: BotGroupRuntime,
  groupId: string,
  target: TeamContextTarget,
  update?: { revision: number; value: TeamContext }
): Promise<ProjectContextView> {
  const initial = groups.store.get(groupId)
  const workspace = initial.teamWorkspace
  if (!workspace) {
    throw new Error('仅限项目聊天室')
  }
  await resolveTeamWorkspace(groups, workspace.id, workspace)
  const available = await workspaceSkills(workspace.path)
  const group = groups.store.get(groupId)
  const repoId = contextKey(group, target.botId)
  const key = target.botId ?? ''
  const saved = groups.store.readTeamContext(repoId, key)
  if (!update) {
    return { value: saved, available }
  }
  if (group.revision !== update.revision || group.teamWorkspace?.id !== workspace.id) {
    throw new Error('成员或任务有变化，请重新打开配置')
  }
  const allowed = new Set([...available, ...saved.skills])
  if (update.value.skills.some((path) => !allowed.has(path))) {
    throw new Error('Skill 不在此工作区，请刷新后重试')
  }
  return {
    value: groups.store.saveTeamContext(repoId, key, {
      ...update.value,
      resources: saved.resources
    }),
    available
  }
}

export async function projectTurnContext(
  store: BotGroupStore,
  group: BotGroup,
  botId: string
): Promise<string> {
  const workspace = group.teamWorkspace
  if (!workspace) {
    return ''
  }
  const repo = contextKey(group, botId)
  const shared = store.readTeamContext(repo, '')
  const personal = store.readTeamContext(repo, botId)
  const selected = new Set([...shared.skills, ...personal.skills])
  const skills = selected.size
    ? (await workspaceSkills(workspace.path)).filter((path) => selected.has(path))
    : []
  const data = JSON.stringify({
    projectMemory: shared.memory,
    projectReferences: shared.resources,
    memberMemory: personal.memory,
    skills
  }).replaceAll('$', '\\u0024')
  return fenceQuotedText(data)
}
