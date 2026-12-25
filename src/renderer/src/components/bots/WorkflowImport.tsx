import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useBotGroups } from '@/lib/bot-group-list'
import { callBotGroupRpc } from '@/lib/bot-group-rpc'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import { workflowSteps, type PackageItem } from '../../../../shared/bots/role-package'
import { botErrorText } from './bot-presentation'
export function WorkflowImport({
  hostId,
  botId,
  item
}: {
  hostId: ExecutionHostId
  botId: string
  item: PackageItem
}) {
  const [busy, wait] = useState(false)
  const groups = useBotGroups(true).filter(
    (g) =>
      g.hostId === hostId &&
      g.teamWorkspace &&
      g.team?.mode === 'execution' &&
      g.team.seats.some((s) => s.botId === botId && s.access !== 'discussion')
  )
  async function send(group: (typeof groups)[number]) {
    wait(true)
    try {
      await callBotGroupRpc(group, 'bots.groups.update', {
        groupId: group.id,
        revision: group.revision,
        teamAction: {
          kind: 'workflow',
          botId,
          title: item.title,
          steps: workflowSteps(item.content)
        }
      })
      toast.success('已导入任务看板，尚未执行')
    } catch (e) {
      toast.error(botErrorText(e))
    } finally {
      wait(false)
    }
  }
  return (
    <details className="rounded-md border p-3">
      <summary className="cursor-pointer">导入工作流草稿 · {item.title}</summary>
      <p className="my-2 whitespace-pre-wrap break-words">{item.content}</p>
      {groups.length ? (
        groups.map((g) => (
          <Button
            key={g.id}
            size="sm"
            disabled={busy}
            variant="outline"
            onClick={() => void send(g)}
          >
            导入到 {g.name}
          </Button>
        ))
      ) : (
        <p>请先将此实例加入项目执行团队，并赋予审查或执行权限。</p>
      )}
    </details>
  )
}
