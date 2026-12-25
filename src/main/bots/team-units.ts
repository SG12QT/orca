import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { z } from 'zod'
import { Library, type unitRequest } from '../../shared/bots/leader-schema'
import { runKeyedSerializedOperation } from '../../shared/concurrency/keyed-serialized-operations'
import { durableWriteTempPath, writeFileDurable } from '../filesystem/durable-file-write'
import { botsRootFolder } from './bot-home'
const queues = new Map<string, Promise<void>>()
// Units contain positions only. Each project must grant its own access.
export function teamUnits(request: z.infer<typeof unitRequest>) {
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
    const units = catalog.units.filter((u) => u.name !== (remove ? op.remove : op.name))
    if (!remove) {
      units.unshift(op)
    }
    const changed = Library.parse({ version: catalog.version + 1, units })
    await mkdir(root, { recursive: true })
    await writeFileDurable(durableWriteTempPath(file), file, JSON.stringify(changed), 0o600)
    return changed
  })
}
