import { LeaderDesk } from './LeaderDesk'
import TeamMap from './TeamMap'
import WorkflowStudio from './WorkflowStudio'
import UsageAudit from './UsageAudit'
import { useTranslate } from '@/i18n/use-translate'
import { useState } from 'react'
import { TeamPageNav, type TeamPage } from './TeamPageNav'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue
} from '@/components/ui/select'
import { callBotRpc } from '@/lib/bot-hosts'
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

type Props = {
  page: TeamPage
  navigate: (page: TeamPage) => void
  group: BotGroup
  threadId?: string
  onChange: (next: BotGroup) => void
}
export function ProjectTeamControls({ group, onChange, threadId, page, navigate }: Props) {
  const t = useTranslate()
  const approvals = {
    ask: t('projectTeam.ask', 'Ask for approval'),
    'accept-edits': t('projectTeam.acceptEdits', 'Accept edits automatically'),
    auto: t('projectTeam.auto', 'Approve automatically')
  }
  const accessLabels = {
    discussion: t('projectTeam.discuss', 'Discuss only'),
    review: t('projectTeam.review', 'Analyze and review'),
    work: t('projectTeam.work', 'Execute tasks')
  }

  const bots = useBotGroupMembers(group).filter((b) => b.hostId === group.hostId)
  const [advanced, setAdvanced] = useState(false)
  const [draft, setDraft] = useState<TeamConfig>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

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
        setError(t('projectTeam.upgradeTeam', 'Update Orca on the project host first.'))
        setSaving(false)
        return false
      }
      onChange(result.group)
      if (teamAction.kind === 'configure') {
        setDraft(undefined)
        navigate('chat')
      }
      setSaving(false)
      return true
    } catch (e) {
      setError(botErrorText(e))
      setSaving(false)
      return false
    }
  }
  function update(botId: string, patch: Partial<TeamSeat>) {
    if (draft) {
      setDraft({
        ...draft,
        curatorBotId:
          draft.curatorBotId === botId && patch.access === 'discussion'
            ? undefined
            : draft.curatorBotId,
        seats: draft.seats.map((s) => (s.botId === botId ? { ...s, ...patch } : s))
      })
    }
  }
  function configure() {
    navigate('roles')
    if (draft) {
      return
    }
    setError('')
    void callBotRpc<{ teamParallel?: boolean }>(group, 'bots.groups.list', {})
      .then((r) => setAdvanced(!!r.teamParallel))
      .catch(() => setAdvanced(false))
    setDraft({
      parallelism: group.team?.parallelism,
      curatorBotId: group.team?.curatorBotId,
      autoReview: group.team?.autoReview,
      mode: group.team?.mode ?? 'discussion',
      seats: group.members.map((m) => seatFor(group.team, m.botId))
    })
  }
  const [selectedRun, chooseRun] = useState<string>()
  const shared = { group, bots, save, saving, error, threadId, configure }
  const [visited, visit] = useState(false)

  return (
    <>
      <TeamPageNav
        bound={!!group.team?.office}
        execution={group.team?.mode === 'execution'}
        page={page}
        navigate={(next) => {
          if (next === 'roles') {
            configure()
            return
          }
          visit(next === 'context')
          navigate(next)
        }}
      />
      <LeaderDesk {...shared} page={page} navigate={navigate} />
      <section hidden={page !== 'flow'} className="min-h-0 flex-1 overflow-auto p-5">
        <WorkflowStudio
          {...shared}
          graph={(run) => {
            chooseRun(run)
            navigate('graph')
          }}
        />
      </section>
      {page === 'graph' && (
        <div className="min-h-0 flex-1 overflow-auto p-5">
          <TeamMap group={group} members={bots} initialRun={selectedRun} />
        </div>
      )}
      {(page === 'usage' || page === 'history') && (
        <div className="min-h-0 flex-1 overflow-auto">
          <UsageAudit key={page} group={group} history={page === 'history'} />
        </div>
      )}
      <section hidden={page !== 'context'} className="min-h-0 flex-1 overflow-auto p-5">
        {visited && (
          <ProjectContextDialog
            group={group}
            bots={bots}
            onBack={() => navigate('chat')}
            onSaved={() => navigate('chat')}
          />
        )}
      </section>
      <section hidden={page !== 'board'} className="min-h-0 flex-1 overflow-auto p-5">
        <ProjectTaskBoard {...shared} />
      </section>
      <section hidden={page !== 'roles'} className="min-h-0 flex-1 overflow-auto p-5">
        {draft && (
          <div className="mx-auto w-full max-w-3xl space-y-5">
            <header>
              <h2 className="text-lg font-semibold">
                {t('projectTeam.rolesTitle', 'Team mode and roles')}
              </h2>
              <p className="text-sm text-muted-foreground">
                {t(
                  'projectTeam.rolesHelp',
                  'These settings apply to the whole team. Use messages for discussion and start tasks from the board. Saving returns queued tasks to draft.'
                )}
              </p>
            </header>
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
                  {mode === 'discussion'
                    ? t('projectTeam.discussion', 'Discussion mode')
                    : t('projectTeam.execution', 'Execution mode')}
                </Button>
              ))}
            </div>
            {draft.mode === 'execution' &&
              (advanced ? (
                <div className="space-y-2 rounded-md border p-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm">{t('projectTeam.parallel', 'Parallel tasks')}</span>
                    <Select
                      value={String(draft.parallelism ?? 1)}
                      onValueChange={(v) => setDraft({ ...draft, parallelism: Number(v) })}
                    >
                      <SelectTrigger aria-label={t('projectTeam.parallel', 'Parallel tasks')}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[1, 2, 3, 4].map((n) => (
                          <SelectItem value={String(n)} key={n}>
                            {n}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t(
                      'projectTeam.parallelHint',
                      'Only independent tasks on different bots can overlap. Use dependencies for shared files.'
                    )}
                  </p>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm">
                      {t('projectTeam.curator', 'Knowledge review after completion')}
                    </span>
                    <Select
                      value={draft.curatorBotId ?? 'off'}
                      onValueChange={(v) =>
                        setDraft({
                          ...draft,
                          autoReview: false,
                          curatorBotId: v === 'off' ? undefined : v
                        })
                      }
                    >
                      <SelectTrigger
                        aria-label={t('projectTeam.curator', 'Knowledge review after completion')}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="off">{t('projectTeam.noDigest', 'Off')}</SelectItem>
                        {bots
                          .filter((b) => seatFor(draft, b.id).access !== 'discussion' && !b.paused)
                          .map((b) => (
                            <SelectItem key={b.id} value={b.id}>
                              {b.name}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t(
                      'projectTeam.curatorHint',
                      'Add a dependent review task for new work. Drafts stay on the board until reviewed.'
                    )}
                  </p>
                  {draft.curatorBotId && (
                    <Label className="flex items-center gap-2 text-xs">
                      <Checkbox
                        checked={draft.autoReview === true}
                        onCheckedChange={(v) => setDraft({ ...draft, autoReview: v === true })}
                      />
                      仅收集新任务的已完成复盘报告，送到资源中心待审，不自动发布
                    </Label>
                  )}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {t(
                    'projectTeam.advanced',
                    'This host needs an update for parallel tasks and automatic knowledge review.'
                  )}
                </p>
              ))}
            {draft.seats.map((seat) => {
              const bot = bots.find((b) => b.id === seat.botId)
              if (!bot) {
                return <p key={seat.botId}>{t('projectTeam.unavailable', 'Member unavailable')}</p>
              }
              const choices = teamApprovals(bot.agent)
              return (
                <div className="space-y-2 border-b pb-3" key={bot.id}>
                  <div className="flex items-center gap-2 text-sm">
                    <BotAvatar bot={bot} className="size-5" />
                    <strong className="truncate">{bot.name}</strong>
                    <span className="text-xs text-muted-foreground">
                      {[bot.agent, bot.launch?.model, bot.paused ? '已暂停' : '']
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <Input
                      aria-label={`${bot.name} ${t('projectTeam.role', 'Role')}`}
                      placeholder={t('projectTeam.roleHint', 'Role, such as developer or tester')}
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
                      <SelectTrigger
                        aria-label={`${bot.name} ${t('projectTeam.taskAccess', 'Task access')}`}
                        className="w-full"
                      >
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
                      <SelectTrigger
                        aria-label={`${bot.name} ${t('projectTeam.approval', 'Approval')}`}
                        className="w-full"
                      >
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
              {t(
                'projectTeam.policyHelp',
                'Discussion members cannot take tasks. Reviewers receive read-only instructions. Workers can edit files and run commands. Roles do not enforce system isolation. Each CLI controls tool approvals. Automatic approval may run commands immediately.'
              )}
            </p>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2 border-t pt-4">
              <Button
                variant="ghost"
                disabled={saving}
                onClick={() => {
                  setDraft(undefined)
                  navigate('chat')
                }}
              >
                {t('projectTeam.cancel', 'Cancel')}
              </Button>
              <Button
                disabled={
                  saving ||
                  draft.seats.some((s) => !s.role.trim() || !bots.some((b) => b.id === s.botId))
                }
                onClick={() => void save({ kind: 'configure', config: draft })}
              >
                {t('projectTeam.saveSettings', 'Save settings')}
              </Button>
            </div>
          </div>
        )}
      </section>
    </>
  )
}
