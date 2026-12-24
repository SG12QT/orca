import { useState } from 'react'
import { Users, MessagesSquare, ListChecks } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog'
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue
} from '@/components/ui/select'
import { callBotGroupRpc } from '@/lib/bot-group-rpc'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import {
  seatFor,
  teamApprovals,
  type TeamAction,
  type TeamConfig,
  type TeamSeat
} from '../../../../shared/bots/project-team'
import { botErrorText } from './bot-presentation'
import { useBotGroupMembers } from './use-bot-group-members'
import { ProjectContextDialog } from './ProjectContextDialog'
import { ProjectTaskBoard } from './ProjectTaskBoard'
import { BotAvatar } from './BotAvatar'

type Props = { group: BotGroup; threadId?: string; onChange: (next: BotGroup) => void }
const approvals = { ask: '询问审批', 'accept-edits': '自动接受编辑', auto: '自动审批' }
const accessLabels = { discussion: '仅讨论', review: '分析与复核', work: '执行工作' }
export function ProjectTeamControls({ group, onChange, threadId }: Props) {
  const bots = useBotGroupMembers(group)
  const [draft, setDraft] = useState<TeamConfig>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const execution = group.team?.mode === 'execution'
  async function save(teamAction: TeamAction) {
    if (saving) {
      return false
    }
    setSaving(true)
    setError('')
    try {
      const result = await callBotGroupRpc<{ group: BotGroup }>(group, 'bots.groups.update', {
        groupId: group.id,
        revision: group.revision,
        teamAction
      })
      if (!result.group.team) {
        throw new Error('请先更新项目所在主机的 Orca 服务端')
      }
      onChange(result.group)
      setDraft(undefined)
      return true
    } catch (e) {
      setError(botErrorText(e))
      return false
    } finally {
      setSaving(false)
    }
  }
  function update(botId: string, patch: Partial<TeamSeat>) {
    if (draft) {
      setDraft({
        ...draft,
        seats: draft.seats.map((s) => (s.botId === botId ? { ...s, ...patch } : s))
      })
    }
  }
  function configure() {
    setError('')
    setDraft({
      mode: group.team?.mode ?? 'discussion',
      seats: group.members.map((m) => seatFor(group.team, m.botId))
    })
  }
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-center gap-1 border-b px-2 py-1 text-xs">
      <Button size="xs" variant="secondary" onClick={configure}>
        {execution ? <ListChecks /> : <MessagesSquare />}
        {execution ? '执行模式' : '讨论模式'}
      </Button>
      <Button size="xs" variant="ghost" onClick={configure}>
        <Users />
        成员分工
      </Button>
      <ProjectContextDialog key={group.id} group={group} bots={bots} />
      <ProjectTaskBoard
        group={group}
        bots={bots}
        threadId={threadId}
        save={save}
        saving={saving}
        error={error}
        configure={configure}
      />
      <Dialog
        open={!!draft}
        onOpenChange={(open) => {
          if (!open && !saving) {
            setDraft(undefined)
          }
        }}
      >
        {draft && (
          <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>团队模式与成员分工</DialogTitle>
              <DialogDescription>
                设置对整个团队生效。普通消息用于讨论，任务从看板启动。保存设置会将等待中的任务退回草稿。
              </DialogDescription>
            </DialogHeader>
            <div className="flex gap-1 rounded-lg bg-muted p-1">
              {(['discussion', 'execution'] as const).map((mode) => (
                <Button
                  key={mode}
                  className="flex-1"
                  size="sm"
                  variant={draft.mode === mode ? 'secondary' : 'ghost'}
                  aria-pressed={draft.mode === mode}
                  onClick={() => setDraft({ ...draft, mode })}
                >
                  {mode === 'discussion' ? '讨论模式' : '执行模式'}
                </Button>
              ))}
            </div>
            {draft.seats.map((seat) => {
              const bot = bots.find((b) => b.id === seat.botId)
              if (!bot) {
                return <p key={seat.botId}>成员暂不可用</p>
              }
              const choices = teamApprovals(bot.agent)
              return (
                <div className="space-y-2 border-b pb-3" key={bot.id}>
                  <div className="flex items-center gap-2 text-sm">
                    <BotAvatar bot={bot} className="size-5" />
                    <strong className="truncate">{bot.name}</strong>
                    <span className="text-xs text-muted-foreground">{bot.agent}</span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <Input
                      aria-label={`${bot.name} 角色`}
                      placeholder="角色，如开发、测试"
                      value={seat.role}
                      maxLength={48}
                      onChange={(e) => update(bot.id, { role: e.target.value })}
                    />
                    <Select
                      value={seat.access}
                      onValueChange={(value) => {
                        if (value === 'work' || value === 'discussion' || value === 'review') {
                          update(bot.id, { access: value, approval: 'ask' })
                        }
                      }}
                    >
                      <SelectTrigger aria-label={`${bot.name} 任务权限`} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(['discussion', 'review', 'work'] as const).map((value) => (
                          <SelectItem
                            key={value}
                            value={value}
                            disabled={!choices.length && value !== 'discussion'}
                          >
                            {accessLabels[value]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select
                      value={seat.approval}
                      disabled={seat.access !== 'work' || choices.length < 2}
                      onValueChange={(value) => {
                        const approval = choices.find((x) => x === value)
                        if (approval) {
                          update(bot.id, { approval })
                        }
                      }}
                    >
                      <SelectTrigger aria-label={`${bot.name} 审批`} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {choices.map((mode) => (
                          <SelectItem key={mode} value={mode}>
                            {approvals[mode]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )
            })}
            <p className="text-xs text-muted-foreground">
              仅讨论成员不能接任务。复核成员会收到只读指令，执行成员可按任务修改文件和运行命令。角色指令不提供系统级隔离，工具审批由各
              CLI 控制。自动审批可能直接执行命令。
            </p>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <DialogFooter>
              <Button variant="ghost" disabled={saving} onClick={() => setDraft(undefined)}>
                取消
              </Button>
              <Button
                disabled={
                  saving ||
                  draft.seats.some((s) => !s.role.trim() || !bots.some((b) => b.id === s.botId))
                }
                onClick={() => void save({ kind: 'configure', config: draft })}
              >
                保存设置
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  )
}
