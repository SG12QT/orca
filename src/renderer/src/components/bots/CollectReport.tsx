import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import type { TeamTask } from '../../../../shared/bots/project-team'
import { manage } from './role-client'
import { botErrorText } from './bot-presentation'
export function CollectReport({ group, task }: { group: BotGroup; task: TeamTask }) {
  const [busy, wait] = useState(false)
  async function send() {
    if (!task.messageId || busy) {
      return
    }
    wait(true)
    try {
      const result = await manage<{ added: number }>(group.hostId, {
        op: 'collect',
        groupId: group.id,
        taskId: task.id,
        messageId: task.messageId,
        reviewed: true
      })
      toast.success(result.added ? `新增 ${result.added} 条待审候选` : '该报告已经处理过')
    } catch (e) {
      toast.error(botErrorText(e))
    } finally {
      wait(false)
    }
  }
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={busy || !task.messageId}
      onClick={() => void send()}
    >
      提炼此报告并送审
    </Button>
  )
}
