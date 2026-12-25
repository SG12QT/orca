import { useState, useEffect } from 'react'
import type { Pulse } from './team-graph-data'
import { readBotHostIds, readLiveBotHostIds } from '@/lib/bot-catalog-snapshot'
import { callBotRpc, type BotOnHost } from '@/lib/bot-hosts'
import { stampBotGroupHost } from '@/lib/bot-group-catalog-snapshot'
export type Host = BotOnHost['hostId']
type HostData = { id: Host; teams: Pulse[]; error?: string; at: number }
export function project(p: Pulse) {
  return p.group.teamWorkspace?.path.split(/[\\/]/).findLast(Boolean) ?? '项目'
}
export function usePulse(tick: number) {
  const [hosts, set] = useState<HostData[]>([])
  const [busy, wait] = useState(true)
  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      if (signal.aborted) {
        return
      }
      const ids = new Set<Host>(['local', ...readBotHostIds(), ...readLiveBotHostIds()])
      const live = new Set<Host>(['local', ...readLiveBotHostIds()])
      wait(true)
      set((prev) => prev.filter((d) => ids.has(d.id)))
      await Promise.all(
        [...ids].map(async (id) => {
          let data: HostData
          try {
            if (!live.has(id)) {
              throw new Error('offline')
            }
            const { teams } = await callBotRpc<{ teams: Pulse[] }>(
              { hostId: id },
              'bots.project.resources',
              { action: 'pulse' },
              { timeoutMs: 9000, signal, abortableLocal: true }
            )
            data = {
              id,
              at: Date.now(),
              teams: teams.map((t) => ({ ...t, group: stampBotGroupHost(id, t.group) }))
            }
          } catch {
            data = { id, at: Date.now(), teams: [], error: live.has(id) ? '读取失败' : '离线' }
          }
          if (!signal.aborted) {
            set((prev) => [...prev.filter((d) => d.id !== id), data])
          }
        })
      )
      if (!signal.aborted) {
        wait(false)
        timer = setTimeout(() => void refresh(), 5000)
      }
    }
    void refresh()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [tick])
  return { hosts, busy }
}
