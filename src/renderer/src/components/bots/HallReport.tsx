import { createContext, useContext, useState } from 'react'
import { Button } from '@/components/ui/button'
import { callBotRpc } from '@/lib/bot-hosts'
import { ellipsizeCodeUnits } from '../../../../shared/text/surrogate-safe-text-slice'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import type { TeamTask } from '../../../../shared/bots/project-team'
import type { HallCommand } from '../../../../shared/bots/hall-schema'
import { botErrorText } from './bot-presentation'

export const HallRoom = createContext<BotGroup | undefined>(undefined)
type Props = { task?: TeamTask; text?: string; messageId?: string; compact?: boolean }
export function HallReport({
  task,
  text = task?.result ?? '',
  messageId = task?.messageId,
  compact
}: Props) {
  const room = useContext(HallRoom)
  const [expanded, toggle] = useState(false)
  const [loading, wait] = useState(false)
  const [saved, set] = useState<{ id: string; text: string }>()
  const [error, warn] = useState('')
  const limit = compact ? 140 : 460
  const archive =
    room &&
    task &&
    messageId &&
    task.hallStep?.long &&
    messageId === task.messageId &&
    text === task.result
  const full = saved?.id === messageId ? saved?.text : undefined
  async function open() {
    if (expanded) {
      toggle(false)
      return
    }
    toggle(true)
    if (!archive || full !== undefined || !task || !messageId || !room) {
      return
    }
    wait(true)
    warn('')
    try {
      const response = await callBotRpc<{ hallReply?: { text: string } }>(
        room,
        'bots.groups.read',
        { groupId: room.id, hallReply: { task: task.id, messageId } }
      )
      if (!response.hallReply) {
        throw new Error('请更新主机后查看全文')
      }
      set({ id: messageId, text: response.hallReply.text })
    } catch (e) {
      warn(botErrorText(e))
    } finally {
      wait(false)
    }
  }
  return (
    <div
      className={compact ? 'mt-1 min-w-0 text-xs leading-5 text-muted-foreground' : 'mt-1 min-w-0'}
    >
      <p className="max-h-96 overflow-auto whitespace-pre-wrap break-words">
        {expanded ? (full ?? text) : ellipsizeCodeUnits(text, limit)}
      </p>
      {expanded && error && <p role="alert">{error}</p>}
      {(text.length > limit || archive) && (
        <Button
          size="xs"
          variant="ghost"
          className="mt-1"
          disabled={loading}
          data-hall-expand={task?.id}
          onClick={() => void open()}
        >
          {loading ? '读取中…' : expanded ? '收起' : '展开全文'}
        </Button>
      )}
    </div>
  )
}
export function HallIssue({
  task,
  send,
  canRecover
}: {
  task: TeamTask
  send: (c: HallCommand) => void
  canRecover: boolean
}) {
  return (
    <div className="space-y-2 rounded-xl border border-destructive/40 p-3">
      <b>阻塞 · {task.title}</b>
      <p className="break-words text-xs">
        {task.result?.includes('too_big') ? '旧版未能接收长回复，可先恢复原消息。' : task.result}
      </p>
      <div className="flex gap-2">
        {canRecover && task.messageId && task.hallStep?.kind === 'bid' && (
          <Button
            size="sm"
            data-hall-recover={task.id}
            onClick={() => send({ op: 'recover', task: task.id })}
          >
            恢复原评估
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={() => send({ op: 'retry', task: task.id })}>
          重新请求 #{task.id}
        </Button>
      </div>
    </div>
  )
}
