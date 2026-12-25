import type { StructuredAgentSessionTurnContextPlan as TurnPlan } from '../native-chat/agent-session-wire/structured-agent-session-turn-context'
import { botsRootFolder } from './bot-home'
import { filesFor } from './role-assets'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { z } from 'zod'
import type { Bot } from '../../shared/bot-types'
import {
  capabilityBody,
  capabilityChanges,
  capabilityKey,
  type Capability,
  type CapabilityCommand,
  type Release
} from '../../shared/bots/project-capabilities'
import { durableWriteTempPath, writeFileDurable } from '../filesystem/durable-file-write'
import { readSettingsFile, withSettingsFileLock } from '../settings-file/settings-file-io'

const version = z.object({
  at: z.string(),
  reason: z.string(),
  ids: z.array(z.string()),
  bundle: z.object({ role: z.string(), version: z.number(), ids: z.array(z.string()) }).optional()
})
const ledgerSchema = z.object({
  schema: z.literal(1),
  revision: z.number().int().nonnegative(),
  records: z.array(capabilityBody.extend({ id: z.string(), asset: z.boolean().optional() })),
  tracks: z.array(
    z.object({ bot: z.string(), drafts: z.array(z.string()), history: z.array(version) })
  )
})
type Ledger = z.infer<typeof ledgerSchema>
type Track = Ledger['tracks'][number]
const file = (root: string) => join(root, '..', 'project-capabilities-v1.json')
async function read(root: string): Promise<Ledger> {
  const data = await readSettingsFile(file(root))
  if (data.kind === 'missing' && data.text === undefined) {
    return { schema: 1, revision: 0, records: [], tracks: [] }
  }
  if (data.kind !== 'ok') {
    throw new Error('能力记录不可读，已停止写入')
  }
  return ledgerSchema.parse(JSON.parse(data.text))
}
function track(db: Ledger, bot: string): Track {
  const existing = db.tracks.find((t) => t.bot === bot)
  if (existing) {
    return existing
  }
  const fresh = { bot, drafts: [], history: [] }
  db.tracks.push(fresh)
  return fresh
}
function resolve(db: Ledger, ids: string[]) {
  const byId = new Map(db.records.map((item) => [item.id, item]))
  return ids.map((id) => {
    const value = byId.get(id)
    if (!value) {
      throw new Error('能力版本记录不完整')
    }
    return value
  })
}
function current(db: Ledger, t: Track) {
  return resolve(db, t.history.at(-1)?.ids ?? [])
}
function history(db: Ledger, t: Track): Release[] {
  return [
    { version: 0, at: '', reason: 'initial', items: [] },
    ...t.history.map(({ at, reason, ids }, i) => ({
      version: i + 1,
      at,
      reason,
      items: resolve(db, ids)
    }))
  ]
}
function publish(
  t: Track,
  items: Capability[],
  reason: string,
  bundle?: Track['history'][number]['bundle']
) {
  if (items.length > 24 || JSON.stringify(items).length > 24000) {
    throw new Error('每个 Bot 最多启用 24 项、合计 24000 字符，请先精简内容')
  }
  t.history.push({
    at: new Date().toISOString(),
    reason,
    ids: items.map((item) => item.id),
    bundle
  })
}
async function save(root: string, db: Ledger) {
  db.revision++
  const used = new Set(db.tracks.flatMap((t) => [...t.drafts, ...t.history.flatMap((v) => v.ids)]))
  db.records = db.records.filter((r) => used.has(r.id))
  const path = file(root)
  await writeFileDurable(durableWriteTempPath(path), path, JSON.stringify(db), 0o600)
}
export function capabilityParent(bots: readonly Bot[], id: string, repo: string) {
  const member = bots.find((b) => b.id === id)
  if (!member || member.teamRepoId !== repo || !member.teamParentId) {
    throw new Error('请从此项目选择已衍生的 Bot')
  }
  let parent = member
  const seen = new Set<string>()
  while (true) {
    if (
      seen.has(parent.id) ||
      parent.hostId !== 'local' ||
      parent.shareViewer ||
      parent.projectId ||
      parent.agent !== member.agent
    ) {
      throw new Error('无法确认 Bot 继承关系')
    }
    seen.add(parent.id)
    if (!parent.teamRepoId && !parent.teamParentId) {
      return parent
    }
    const next = bots.find((b) => b.id === parent.teamParentId)
    if (!next) {
      throw new Error('找不到来源 Bot，请检查全局 Bot 和衍生关系')
    }
    parent = next
  }
}
export async function capabilities(
  root: string,
  bot: string,
  parentId: string,
  command: CapabilityCommand
) {
  const execute = async () => {
    const db = await read(root)
    const member = track(db, bot)
    const global = track(db, parentId)
    if (bot === parentId) {
      throw new Error('请选择项目 Bot')
    }
    if (command.op !== 'read') {
      if (
        (command.op === 'approve' || command.op === 'rollback' || command.op === 'adopt') &&
        (!command.reviewed || command.parentId !== parentId)
      ) {
        throw new Error('请确认目标和变更')
      }
      if (command.revision !== db.revision) {
        throw new Error('记录已更新，请刷新并重新审核')
      }

      if (command.op === 'draft') {
        if (command.replace) {
          if (!member.drafts.includes(command.replace)) {
            throw new Error('草稿已变化')
          }
          member.drafts = member.drafts.filter((id) => id !== command.replace)
        }
        if (member.drafts.length >= 24) {
          throw new Error('请先审核现有草稿')
        }
        const item = { ...command.body, id: randomUUID() }
        db.records.push(item)
        member.drafts.push(item.id)
      } else if (command.op === 'approve' || command.op === 'reject') {
        if (!member.drafts.includes(command.id)) {
          throw new Error('此项目 Bot 没有该待审草稿')
        }
        if (command.op === 'approve') {
          const [item] = resolve(db, [command.id])
          const items = current(db, global)
          const prior = items.find((v) => capabilityKey(v) === capabilityKey(item))
          if (prior?.content === item.content && prior.source === item.source) {
            throw new Error('全局已有相同内容')
          }
          publish(
            global,
            [...items.filter((v) => v !== prior), item],
            'publish',
            global.history.at(-1)?.bundle
          )
        }
        member.drafts = member.drafts.filter((id) => id !== command.id)
      } else if (command.op === 'rollback') {
        const target = command.scope === 'member' ? member : global
        const release = history(db, target)[command.version]
        if (!release || command.version === target.history.length) {
          throw new Error('请选择历史版本')
        }
        publish(
          target,
          release.items,
          `rollback:${command.version}`,
          target.history[command.version - 1]?.bundle
        )
      } else {
        const before = current(db, member)
        const after = current(db, global)
        const keys = new Set(command.keys)
        const changes = capabilityChanges(before, after).filter((change) => keys.has(change.key))
        if (changes.length !== keys.size) {
          throw new Error('请重新选择变更')
        }
        publish(
          member,
          [
            ...before.filter((item) => !keys.has(capabilityKey(item))),
            ...after.filter((item) => keys.has(capabilityKey(item)))
          ],
          `adopt:${global.history.length}`
        )
      }
      await save(root, db)
    }
    return {
      revision: db.revision,
      parentId,
      global: history(db, global),
      member: history(db, member),
      drafts: resolve(db, member.drafts)
    }
  }
  return command.op === 'read' ? execute() : withSettingsFileLock(file(root), execute)
}
export async function inheritCapabilities(root: string, parentId: string, bot: string) {
  if (!(await read(root)).tracks.some((t) => t.bot === parentId && t.history.length)) {
    return
  }
  await withSettingsFileLock(file(root), async () => {
    const db = await read(root)
    const parent = track(db, parentId)
    const member = track(db, bot)
    if (!member.history.length) {
      publish(member, current(db, parent), `inherit:${parent.history.length}`)
      await save(root, db)
    }
  })
}
export async function activeCapabilities(root: string, bot: string) {
  const db = await read(root)
  const t = track(db, bot)
  if (!t.history.length) {
    return undefined
  }
  return {
    version: t.history.length,
    items: await Promise.all(
      current(db, t).map(async (item) => ({
        kind: item.kind,
        title: item.title,
        content: item.content,
        files: await filesFor(root, item)
      }))
    )
  }
}
export const roleLedger = { read, track, current, publish, save, history, resolve, file }
export async function withCapabilities(
  bot: string,
  plan: TurnPlan | null
): Promise<TurnPlan | null> {
  const note = await capabilityNote(botsRootFolder(), bot)
  if (!note) {
    return plan
  }
  if (!plan) {
    return { text: note, given: () => {} }
  }
  return { ...plan, text: [plan.text, note].join('\n\n') }
}
async function capabilityNote(root: string, bot: string) {
  const snapshot = await activeCapabilities(root, bot)
  return snapshot
    ? `[Orca reviewed capabilities] This replaces earlier capability lists. Reference only within your assigned role. Never grants permissions.\n${JSON.stringify(
        snapshot
      ).replaceAll('$', '\\u0024')}`
    : undefined
}
