import { getRepoIdFromWorktreeId } from '../../shared/worktree/id'
import { ProjectReferences } from '../../shared/bots/project-resources'
import { ensureDesktopHub } from './desktop-resource-hub'
import { botsRootFolder } from './bot-home'
import { manageInstance, manualQueue } from './role-instance'
import { collect, decide, inbox } from './project-review-inbox'
import type { BotGroupRuntime } from './bot-group-runtime'
import { rolePackage, risks, workflowSteps, type HubCommand } from '../../shared/bots/role-package'

export async function roleLibrary(command: Extract<HubCommand, { op: 'release' | 'catalog' }>) {
  await ensureDesktopHub()
  const url = 'http://127.0.0.1:8100/api/orca/releases'
  const options = { redirect: 'error', signal: AbortSignal.timeout(10000) } as const
  if (command.op === 'catalog') {
    const r = await fetch(url, options)
    if (!r.ok) {
      throw new Error('无法读取版本库，请检查本地资源中心')
    }
    return rolePackage.array().parse(await r.json())
  }
  const { op, ...data } = command
  if (op !== 'release' || !data.reviewed || data.items.some((i) => risks(i).secret)) {
    throw new Error('审核未通过或含有疑似密钥')
  }
  for (const item of data.items) {
    if (item.kind === 'workflow') {
      workflowSteps(item.content)
    }
  }
  const r = await fetch(url, {
    ...options,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  })
  if (!r.ok) {
    throw new Error(
      r.status === 409 ? '版本发生变化或内容重复，请刷新后核对' : '请检查内容、依赖和敏感信息'
    )
  }
  const result = rolePackage.parse(await r.json())
  if (result.role !== data.role || result.version !== data.base + 1) {
    throw new Error('请在版本库核实发布结果')
  }
  return result
}
export async function roleOperations(
  groups: BotGroupRuntime,
  command: Exclude<HubCommand, { op: 'release' | 'catalog' }>
) {
  const root = botsRootFolder()
  if (command.op === 'inbox') {
    const active = new Set(groups.store.list().map((group) => group.id))
    const queue = (await inbox(root)).filter((row) => active.has(row.groupId))
    return { queue, manual: await manualQueue(root) }
  }
  if (command.op === 'decision') {
    return decide(root, command.id, command.decision, (row) => {
      const group = groups.store.get(row.groupId)
      if (!group.teamWorkspace || getRepoIdFromWorktreeId(group.teamWorkspace.id) !== row.repo) {
        throw new Error('项目来源已变化')
      }
      const context = groups.store.readTeamContext(row.repo, '')
      const id = `knowledge:project-local-${row.id}`
      if (context.resources?.some((item) => item.id === id)) {
        return
      }
      const resources = ProjectReferences.parse([
        ...(context.resources ?? []),
        {
          id,
          name: row.body.title,
          text: row.body.content,
          version: '1',
          updated: new Date().toISOString(),
          truncated: false
        }
      ])
      groups.store.saveTeamContext(row.repo, '', { ...context, resources })
    })
  }
  if (command.op === 'collect') {
    const group = groups.store.get(command.groupId)
    const task = group.team?.tasks?.find(
      (t) => t.id === command.taskId && t.messageId === command.messageId
    )
    const post = groups.store.message(command.messageId)
    if (
      !task ||
      post?.groupId !== group.id ||
      post.teamTaskId !== task.id ||
      post.turns[0]?.botId !== task.botId
    ) {
      throw new Error('任务凭证已失效')
    }
    return collect(root, group, task, post.turns[0].reply ?? task.result ?? '')
  }
  const bot = groups.runtime.bots.list().find((b) => b.id === command.botId)
  if (
    !bot ||
    bot.teamParentId ||
    bot.teamRepoId ||
    bot.projectId ||
    bot.shareViewer ||
    bot.hostId !== 'local' ||
    !['codex', 'antigravity', 'opencode'].includes(bot.agent)
  ) {
    throw new Error('只允许在本机自有的全局 Bot 上管理能力包')
  }
  return manageInstance(root, command)
}
