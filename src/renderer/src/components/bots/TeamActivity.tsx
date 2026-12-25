import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { callBotRpc, type BotOnHost } from '@/lib/bot-hosts'
import type { TeamEvent } from '../../../../shared/bots/team-audit'
import type { AgentJournalRenderItem } from '../../../../shared/agent-session/journal/agent-session-journal-types'

export function TeamActivity({ hostId, event }: { hostId: BotOnHost['hostId']; event: TeamEvent }) {
  const [rows, set] = useState<string[]>()
  const [busy, wait] = useState(false)
  async function open() {
    wait(true)
    try {
      const { items } = await callBotRpc<{ items: AgentJournalRenderItem[] }>(
        { hostId },
        'bots.groups.turnRows',
        { groupId: event.groupId, threadId: event.threadId, operationId: event.operation }
      )
      const lines = items.flatMap(({ body, observedAt }) => {
        const time = new Date(observedAt).toLocaleTimeString()
        switch (body.kind) {
          case 'diff':
            return [`${time} · 文件变更 · ${(body.paths ?? [body.path]).join('、')}`]
          case 'tool-call':
            return [`${time} · 工具 · ${body.name} · ${body.state}`]
          case 'approval':
            return [`${time} · 审批 · ${body.toolName ?? body.title} · ${body.resolution.state}`]
          default:
            return []
        }
      })
      set(lines.length ? lines : ['本轮未找到可读取的工具、文件变更或审批记录。'])
    } catch {
      set(['暂时无法读取本轮日志。'])
    } finally {
      wait(false)
    }
  }
  return (
    <div className="pt-2">
      <Button variant="outline" size="xs" disabled={busy} onClick={() => void open()}>
        {busy ? '读取中' : '查看工具、文件和审批记录'}
      </Button>
      {rows && <pre className="mt-2 whitespace-pre-wrap">{rows.join('\n')}</pre>}
    </div>
  )
}
