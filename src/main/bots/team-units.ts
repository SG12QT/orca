import { randomUUID } from 'node:crypto'
import type { Bot } from '../../shared/bot-types'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { z } from 'zod'
import { Library, type unitRequest } from '../../shared/bots/leader-schema'
import { runKeyedSerializedOperation } from '../../shared/concurrency/keyed-serialized-operations'
import { durableWriteTempPath, writeFileDurable } from '../filesystem/durable-file-write'
import { botsRootFolder } from './bot-home'
const queues = new Map<string, Promise<void>>()
// Units contain positions only. Each project must grant its own access.
export function teamUnits(request: z.infer<typeof unitRequest>, bots?: readonly Bot[]) {
  const root = botsRootFolder(),
    file = join(root, '.team-units.json')
  return runKeyedSerializedOperation(queues, file, async () => {
    const text = await readFile(file, 'utf8').catch((e: NodeJS.ErrnoException) => {
      if (e.code !== 'ENOENT') {
        throw e
      }
      return null
    })
    const catalog: Library =
      text === null ? { version: 0, units: [] } : Library.parse(JSON.parse(text))
    const edit = request.change
    if (!edit) {
      return catalog
    }
    if (edit.version !== catalog.version) {
      throw new Error('团队名录已更新，请刷新')
    }
    const op = edit.operation,
      remove = 'remove' in op
    const prior = catalog.units.find((u) =>
      remove ? u.name === op.remove : op.id ? u.id === op.id : u.name === op.name
    )
    const units = catalog.units.filter((u) => u !== prior)
    if (!remove) {
      if (
        !bots ||
        op.positions.some(
          (p) =>
            !bots.some((b) => b.id === p.botId && !b.teamRepoId && !b.projectId && !b.shareViewer)
        )
      ) {
        throw new Error('团队名录只能使用当前主机的全局 Bot')
      }
      if ((op.id && !prior) || units.some((u) => u.name === op.name)) {
        throw new Error('团队名称重复或已被删除')
      }
      const positions = op.positions.map((p) => ({
        ...prior?.positions.find((old) => old.botId === p.botId),
        ...p
      }))
      units.unshift({ ...prior, ...op, positions, id: prior?.id ?? randomUUID() })
    }
    const changed = Library.parse({ version: catalog.version + 1, units })
    await mkdir(root, { recursive: true })
    await writeFileDurable(durableWriteTempPath(file), file, JSON.stringify(changed), 0o600)
    return changed
  })
}
