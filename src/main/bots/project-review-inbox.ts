import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import type { BotGroup } from '../../shared/bots/bot-group'
import type { TeamTask } from '../../shared/bots/project-team'
import { getRepoIdFromWorktreeId } from '../../shared/worktree/id'
import {
  packageItem,
  risks,
  type Candidate,
  type PackageItem
} from '../../shared/bots/role-package'
import { readSettingsFile, withSettingsFileLock } from '../settings-file/settings-file-io'
import { durableWriteTempPath, writeFileDurable } from '../filesystem/durable-file-write'
import { z } from 'zod'
const file = (root: string) => join(root, '..', 'project-review-inbox.json')
const schema = z.array(
  z.object({
    id: z.string(),
    repo: z.string(),
    botId: z.string(),
    groupId: z.string(),
    messageId: z.string(),
    taskId: z.number(),
    origin: z.number(),
    at: z.string(),
    body: packageItem,
    state: z.enum(['pending', 'private', 'rejected', 'published'])
  })
)
async function load(root: string): Promise<Candidate[]> {
  const raw = await readSettingsFile(file(root))
  if (raw.kind === 'missing' && raw.text === undefined) {
    return []
  }
  if (raw.kind !== 'ok') {
    throw new Error('待审记录不可读')
  }
  return schema.parse(JSON.parse(raw.text))
}
export async function inbox(root: string) {
  return (await load(root)).filter((v) => v.state === 'pending')
}
async function save(root: string, records: Candidate[]) {
  const path = file(root)
  await writeFileDurable(durableWriteTempPath(path), path, JSON.stringify(records), 0o600)
}
export async function decide(
  root: string,
  id: string,
  state: Exclude<Candidate['state'], 'pending'>,
  keep?: (row: Candidate) => void
) {
  return withSettingsFileLock(file(root), async () => {
    const records = await load(root)
    const item = records.find((c) => c.id === id)
    if (!item || item.state !== 'pending') {
      throw new Error('候选已处理，请刷新')
    }
    if (state === 'private') {
      if (!keep) {
        throw new Error('项目未选择')
      }
      keep(item)
    }
    item.state = state
    item.body = { kind: item.body.kind, title: '—', source: '—', content: '—' }
    await save(root, records)
    return { ok: true }
  })
}
function extract(result: string, title: string, source: string) {
  const text = result.replace(/\n?TEAM_DONE\s*$/u, '').trim()
  const entries: PackageItem[] = []
  for (const line of text.split(/\r?\n/u)) {
    const match = /^\s*\[(knowledge|skill|workflow|counterexample|duty)\]\s*([^|]+)\|(.+)$/iu.exec(
      line
    )
    if (!match) {
      continue
    }
    const parsed = packageItem.safeParse({
      kind: match[1].toLowerCase(),
      title: match[2],
      content: match[3].replaceAll(' → ', '\n'),
      source
    })
    if (parsed.success) {
      entries.push(parsed.data)
    }
  }
  if (!entries.length && text) {
    entries.push({
      kind: 'knowledge',
      title: title.trim().slice(0, 120),
      content: text.slice(0, 6000),
      source
    })
  }
  return entries.filter((i) => !risks(i).secret).slice(0, 8)
}
export async function collect(root: string, group: BotGroup, task: TeamTask, result: string) {
  if (!group.teamWorkspace || !task.messageId || task.status !== 'done') {
    throw new Error('只接收有完成凭证的项目任务')
  }
  const messageId = task.messageId
  const origin = group.team?.tasks?.find((t) => t.id === task.digestFor) ?? task
  const items = extract(result, origin.title, `任务 #${origin.id} · 复核报告 #${task.id}`)
  if (!items.length) {
    throw new Error('内容为空或有疑似敏感信息，请先手动整理')
  }
  const repo = getRepoIdFromWorktreeId(group.teamWorkspace.id)
  return withSettingsFileLock(file(root), async () => {
    const rows = await load(root)
    if (rows.some((r) => r.messageId === messageId && r.groupId === group.id)) {
      return { added: 0 }
    }
    const unique = new Set<string>()
    for (const body of items) {
      const key = JSON.stringify(body)
      if (unique.has(key)) {
        continue
      }
      unique.add(key)
      rows.push({
        id: randomUUID(),
        repo,
        groupId: group.id,
        taskId: task.id,
        origin: origin.id,
        botId: task.botId,
        messageId,
        at: new Date().toISOString(),
        body,
        state: 'pending'
      })
    }
    await save(root, rows)
    return { added: unique.size }
  })
}
