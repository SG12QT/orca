import { callBotRpc } from '@/lib/bot-hosts'
import { createBot } from '@/lib/bot-catalog'
import { refreshBotHostGroups } from '@/lib/bot-group-list'
import { callBotGroupRpc } from '@/lib/bot-group-rpc'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import { getRepoIdFromWorktreeId } from '../../../../shared/worktree/id'
import { sliceAtCodeUnitLimit as clip } from '../../../../shared/text/surrogate-safe-text-slice'
import { pmRoles } from '../../../../shared/bots/pm-engine'
import {
  profiles,
  notebook,
  plan,
  type Notebook,
  type Approval
} from '../../../../shared/bots/pm-schema'
import type { TeamTarget } from './ProjectTeamMenu'
import { openCreatedBotGroup } from './bot-create-open'
const route = 'bots.project.resources'
export async function pmBook(t: TeamTarget, change?: Notebook) {
  if (!t.id && t.hostId !== 'local') {
    throw new Error('请在本机打开全局项目经理')
  }
  const data = await callBotRpc(t, route, { action: 'pm', workspaceId: t.id || undefined, change })
  return notebook.parse(data)
}
export async function askPm(t: TeamTarget, book: Notebook, text: string, runs: BotGroup[]) {
  const context = runs.slice(0, 10).map((g) => {
    const p = g.team?.pm
    const results = t.id
      ? g.team?.tasks
          ?.filter((x) => !x.superseded && x.result)
          .slice(-2)
          .map((x) => clip(x.result!, 550))
      : undefined
    return { name: g.name, phase: p?.phase, calls: p?.used, results }
  })
  return plan.parse(
    await callBotRpc(
      { hostId: 'local' },
      route,
      {
        action: 'pmPlan',
        text,
        book,
        context: clip(JSON.stringify(context), 6000),
        project: t.id ? clip(`${t.hostId} · ${t.path}`, 1000) : undefined
      },
      { timeoutMs: 125000 }
    )
  )
}
export async function dispatchPm(t: TeamTarget, book: Notebook, a: Approval) {
  const { hostId, id, path } = t
  const caps = await callBotRpc<{ teamPM?: boolean; groups: BotGroup[] }>(t, 'bots.groups.list', {})
  if (!id || !caps.teamPM) {
    throw new Error('请先连接支持 PM 的项目主机')
  }
  const saved = await pmBook(t)
  if (
    saved.version !== book.version ||
    saved.draft?.id !== a.planId ||
    caps.groups.some((g) => g.team?.pm?.plan.id === a.planId)
  ) {
    throw new Error('计划已更新或已派发，请刷新工作记录')
  }
  const { bots } = await callBotRpc<{ bots: Bot[] }>(t, 'bots.list', {})
  const botIds: string[] = []
  const used = new Set(bots.map((b) => b.name.toLowerCase()))
  for (const role of pmRoles(saved.draft)) {
    const profile = profiles[role]
    const parent = bots.find(
      (b) =>
        !b.projectId &&
        !b.teamRepoId &&
        !b.shareViewer &&
        b.name === profile.parent &&
        b.agent === profile.agent
    )
    if (parent?.paused) {
      throw new Error(`${profile.parent} 已暂停`)
    }
    const base = `${profile.parent} · ${clip(path.split(/[\\/]/u).findLast(Boolean) ?? '项目', 32)}`
    let name = base
    for (let i = 2; used.has(name.toLowerCase()); i++) {
      name = `${base} ${i}`
    }
    used.add(name.toLowerCase())
    const existing =
      !parent &&
      bots.find(
        (b) =>
          b.teamRepoId === getRepoIdFromWorktreeId(id) &&
          !b.teamParentId &&
          b.agent === profile.agent &&
          b.name === base &&
          b.launch?.model === profile.model
      )
    const child =
      existing ||
      (await createBot(hostId, {
        name,
        agent: profile.agent,
        forGroup: true,
        teamWorkspaceId: id,
        ...(parent
          ? { teamParentId: parent.id, reuseTeamMember: true as const }
          : { launch: { model: profile.model } })
      }))
    if (
      child.teamRepoId !== getRepoIdFromWorktreeId(id) ||
      child.teamParentId !== parent?.id ||
      child.paused
    ) {
      throw new Error('项目执行成员不可用')
    }
    botIds.push(child.id)
  }
  const { group } = await callBotGroupRpc<{ group: BotGroup }>(t, 'bots.groups.create', {
    name: `PM · ${clip(saved.draft.text.replace(/\p{Cc}/gu, ' '), 48)}`,
    teamWorkspaceId: id,
    botIds,
    pmRequest: a
  })
  if (!group.team?.pm || group.teamWorkspace?.id !== id) {
    throw new Error('请刷新工作记录核对派发状态')
  }
  await refreshBotHostGroups(hostId).catch(() => undefined)
  openCreatedBotGroup(group)
}
