import type { CodexJournalTranslatorDeps } from './codex-structured-journal-contracts'
import { codexUsage, trackUsage } from '../../../usage/model-usage-ledger'

export function meterCodex(base: CodexJournalTranslatorDeps, live: boolean) {
  const session = base.sessionId
  if (!live || base.historyImport || !session) {
    return { deps: base, observe: undefined }
  }
  const ids = new Map<string, string>()
  const deps: CodexJournalTranslatorDeps = {
    ...base,
    onUserMessageEcho(id, item) {
      if (item.provider === 'codex') {
        if (ids.size >= 512) {
          ids.clear()
        }
        ids.set(item.turnId, id)
      }
      base.onUserMessageEcho?.(id, item)
    }
  }
  return {
    deps,
    observe(thread: string, params: unknown, at: number, active?: string) {
      const entry = codexUsage(session, thread, params, at, active)
      if (entry) {
        trackUsage({ ...entry, operation: ids.get(entry.turn) })
      }
    }
  }
}
