import { createHash } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { z } from 'zod'
import {
  notebook,
  blankBook,
  type pmRequest,
  profiles,
  type Approval
} from '../../shared/bots/pm-schema'
import { startPm, pmRoles } from '../../shared/bots/pm-engine'
import { checkConfig } from '../../shared/bots/project-team'
import { getRepoIdFromWorktreeId } from '../../shared/worktree/id'
import type { Bot } from '../../shared/bot-types'
import type { BotGroup } from '../../shared/bots/bot-group'
import { runKeyedSerializedOperation } from '../../shared/concurrency/keyed-serialized-operations'
import { durableWriteTempPath, writeFileDurable } from '../filesystem/durable-file-write'
import { botsRootFolder } from './bot-home'
import { resolveBotWorkspace } from './bot-group-workspace'
import type { BotGroupRuntime } from './bot-group-runtime'
import { botEffectivePermissionMode } from './bot-start-options'
const queues = new Map<string, Promise<void>>()
export async function pmNotebook(
  runtime: BotGroupRuntime['runtime'],
  q: z.infer<typeof pmRequest>
) {
  const target = q.workspaceId ? await resolveBotWorkspace(runtime, q.workspaceId) : undefined
  const key = target ? createHash('sha256').update(JSON.stringify(target)).digest('hex') : 'local'
  const root = botsRootFolder(),
    file = join(root, `.pm-${key}.json`)
  return runKeyedSerializedOperation(queues, file, async () => {
    const raw = await readFile(file, 'utf8').catch((e: NodeJS.ErrnoException) => {
      if (e.code !== 'ENOENT') {
        throw e
      }
      return null
    })
    const book = raw === null ? blankBook() : notebook.parse(JSON.parse(raw))
    if (!q.change) {
      return book
    }
    if (book.version !== q.change.version) {
      throw new Error('项目对话已更新，请刷新后重试')
    }
    const next = notebook.parse({ ...q.change, version: book.version + 1 })
    await mkdir(root, { recursive: true })
    await writeFileDurable(durableWriteTempPath(file), file, JSON.stringify(next), 0o600)
    return next
  })
}
export function busyWriter(g: BotGroup) {
  return !!(
    (g.team?.pm?.writes &&
      (g.team.pm.phase === 'working' || g.team.tasks?.some((t) => t.status === 'running'))) ||
    (g.team?.hall?.authorized &&
      (g.team.hall.phase === 'working' || g.team.tasks?.some((t) => t.status === 'running')))
  )
}
export function checkDispatch(
  groups: BotGroupRuntime,
  workspace: string,
  planId: string,
  writes: boolean,
  except?: string
) {
  for (const g of groups.store.list({ strict: true })) {
    if (g.id === except) {
      continue
    }
    if (g.team?.pm?.plan.id === planId) {
      throw new Error('此计划已经派发，请打开工作记录')
    }
    if (writes && workspace === g.teamWorkspace?.id && busyWriter(g)) {
      throw new Error('该工作区已有写入计划，请等待完成')
    }
  }
}
export async function beginPm(
  groups: BotGroupRuntime,
  bots: Bot[],
  workspaceId: string | undefined,
  a: Approval
) {
  if (!workspaceId) {
    throw new Error('请从绑定的项目派发')
  }
  const book = await pmNotebook(groups.runtime, { action: 'pm', workspaceId })
  const roles = book.draft ? pmRoles(book.draft) : []
  if (
    bots.some(
      (b, i) =>
        b.paused ||
        b.teamRepoId !== getRepoIdFromWorktreeId(workspaceId) ||
        b.agent !== profiles[roles[i]]?.agent
    )
  ) {
    throw new Error('需要当前项目匹配的执行成员')
  }
  const settings = groups.runtime.requireStore().getSettings()
  const result = startPm(
    book,
    a,
    bots.map((b) => b.id),
    bots.filter((b) => botEffectivePermissionMode(settings, b) === 'auto').map((b) => b.id)
  )
  checkConfig(result, bots)
  checkDispatch(groups, workspaceId, a.planId, result.pm.writes)
  return result
}
