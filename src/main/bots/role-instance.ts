import { withSettingsFileLock } from '../settings-file/settings-file-io'
import { roleLedger as ledger } from './project-capabilities'
import { filesFor, materialize, support } from './role-assets'
import {
  entryKey,
  portable,
  risks,
  sameItem,
  type HubCommand,
  type RoleState
} from '../../shared/bots/role-package'

type Command = Extract<HubCommand, { op: 'install' | 'restore' | 'status' }>
export async function manageInstance(root: string, input: Command): Promise<RoleState> {
  const supported = await support()
  async function run() {
    const db = await ledger.read(root)
    const target = ledger.track(db, input.botId)
    const latest = target.history.at(-1)
    if (input.op !== 'status') {
      if (input.reviewed !== true || input.base !== target.history.length) {
        throw new Error('目标版本已变化，请刷新再确认')
      }
      if (input.op === 'restore') {
        const previous = input.version === 0 ? undefined : target.history[input.version - 1]
        if (input.version >= target.history.length) {
          throw new Error('回滚版本不可用')
        }
        const items = ledger.resolve(db, previous?.ids ?? [])
        for (const item of items) {
          await filesFor(root, item)
        }
        ledger.publish(target, items, `rollback:${input.version}`, previous?.bundle)
      } else {
        const { items, requires, role, version } = input.pack
        if (!version || requires.some((dep) => !supported.includes(dep))) {
          throw new Error('依赖不满足，未安装')
        }
        if (
          new Set(items.map(entryKey)).size !== items.length ||
          JSON.stringify(items).length > 22000 ||
          items.some((i) => risks(i).secret)
        ) {
          throw new Error('拒绝重复、过大或含敏感信息的能力包')
        }
        const bound = latest?.bundle
        if (bound && bound.role !== role) {
          throw new Error('实例已绑定其他角色，请选择其他 Bot')
        }
        const current = ledger.current(db, target)
        const own = current.filter((i) => !bound?.ids.includes(i.id))
        const keys = new Set(own.map(entryKey))
        if (items.some((i) => keys.has(entryKey(i)))) {
          throw new Error('与目标本地同名能力冲突，请先改名或合并')
        }
        const managed: typeof current = []
        for (const item of items) {
          const prior = current.find((i) => bound?.ids.includes(i.id) && sameItem(item, i))
          if (prior) {
            await filesFor(root, prior)
            managed.push(prior)
            continue
          }
          const value = await materialize(root, portable(item))
          db.records.push(value)
          managed.push(value)
        }
        const ids = managed.map((i) => i.id)
        if (bound?.version === version && JSON.stringify(bound.ids) === JSON.stringify(ids)) {
          throw new Error('当前已是该版本')
        }
        ledger.publish(target, [...own, ...managed], `install:${version}`, { role, version, ids })
      }
      await ledger.save(root, db)
    }
    const binding = target.history.at(-1)?.bundle
    const current = ledger.current(db, target)
    return {
      supported,
      version: target.history.length,
      role: binding?.role,
      installed: binding?.version,
      items: current.map(portable),
      managed: current.filter((i) => binding?.ids.includes(i.id)).map(entryKey),
      history: ledger.history(db, target).map((v) => ({ ...v, items: v.items.map(portable) }))
    }
  }
  return input.op === 'status' ? run() : withSettingsFileLock(ledger.file(root), run)
}
export async function manualQueue(root: string) {
  return (await ledger.read(root)).tracks
    .filter((t) => t.drafts.length)
    .map((t) => ({ botId: t.bot, count: t.drafts.length }))
}
