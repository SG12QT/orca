import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogContent,
  DialogFooter
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'
import { useBots, createBot } from '@/lib/bot-catalog'
import { callBotRpc } from '@/lib/bot-hosts'
import { getRepoExecutionHostId } from '../../../../shared/execution-host/execution-host'
import { getRepoMainWorktreeId } from '../../../../shared/worktree/id'
import { sliceAtCodeUnitLimit } from '../../../../shared/text/surrogate-safe-text-slice'
import { botErrorText } from './bot-presentation'
import type { TeamTarget } from './ProjectTeamMenu'

export default function ReuseProjectBot({
  target,
  onClose
}: {
  target: TeamTarget
  onClose: () => void
}) {
  const t = useTranslate()
  const repos = useAppStoreKey('repos').filter((r) => getRepoExecutionHostId(r) === target.hostId)
  const all = useBots(true, 'roster').filter((b) => b.hostId === target.hostId)
  const fromBot = !!target.sourceBotId
  const [choice, pick] = useState('')
  const [custom, rename] = useState<string>()
  const [model, changeModel] = useState('')
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const pending = useRef(false)
  const candidates = all.filter(
    (b) =>
      b.teamRepoId &&
      !b.projectId &&
      !b.shareViewer &&
      ['codex', 'opencode', 'antigravity'].includes(b.agent) &&
      (fromBot ? b.teamRepoId === target.repoId : b.teamRepoId !== target.repoId) &&
      repos.some((r) => r.id === b.teamRepoId)
  )
  const destinations = repos.filter((r) => r.id !== target.repoId)
  const bot = candidates.find((b) => b.id === (target.sourceBotId ?? choice))
  const destination = repos.find((r) => r.id === (fromBot ? choice : target.repoId))
  const source = repos.find((r) => r.id === bot?.teamRepoId)
  const fallback =
    bot && destination
      ? `${sliceAtCodeUnitLimit(bot.name, 31)} · ${sliceAtCodeUnitLimit(destination.displayName, 30)}`
      : ''
  const name = custom ?? fallback
  const parent = all.find(
    (b) => b.id === bot?.teamParentId && !b.teamRepoId && !b.projectId && b.agent === bot?.agent
  )
  const effective = bot?.launch ?? parent?.launch
  const duplicate = all.some((b) => b.name.toLowerCase() === name.trim().toLowerCase())
  const ready = bot && destination && source && name.trim() && !duplicate
  const unavailable = t(
    'projectTeam.reuseUpgrade',
    'Update Orca on this host to reuse project bots.'
  )
  async function save() {
    if (!ready || !bot?.teamRepoId || !destination || pending.current) {
      return
    }
    pending.current = true
    wait(true)
    fail('')
    try {
      const flags = await callBotRpc<{ teamBotReuse?: boolean }>(target, 'bots.groups.list', {})
      if (!flags.teamBotReuse) {
        throw new Error(unavailable)
      }
      const child = await createBot(target.hostId, {
        forGroup: true,
        teamWorkspaceId: getRepoMainWorktreeId(destination),
        teamParentId: bot.id,
        reuseFromRepoId: bot.teamRepoId,
        agent: bot.agent,
        name: name.trim(),
        ...(model.trim() ? { launch: { model: model.trim() } } : {})
      })
      if (child.teamRepoId !== destination.id || child.teamParentId !== bot.id) {
        throw new Error(unavailable)
      }
      toast.success(
        t('projectTeam.reuseDone', 'Added {{name}} to {{project}}', {
          name: child.name,
          project: destination.displayName
        })
      )
      onClose()
    } catch (e) {
      fail(botErrorText(e))
    } finally {
      wait(false)
      pending.current = false
    }
  }
  const empty = fromBot ? !destinations.length : !candidates.length
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) {
          onClose()
        }
      }}
    >
      <DialogContent scrollable>
        <DialogHeader>
          <DialogTitle>
            {fromBot
              ? t('projectTeam.reuseTo', 'Reuse in another project')
              : t('projectTeam.reuseFrom', 'Reuse a bot from another project')}
          </DialogTitle>
          <DialogDescription>{fromBot ? bot?.name : target.path}</DialogDescription>
        </DialogHeader>
        <Label htmlFor="reuse-source">
          {fromBot
            ? t('projectTeam.reuseDestination', 'Destination project')
            : t('projectTeam.reuseSource', 'Source project and bot')}
        </Label>
        <Select
          value={choice}
          onValueChange={(v) => {
            pick(v)
            rename(undefined)
            changeModel('')
            fail('')
          }}
          disabled={busy || empty}
        >
          <SelectTrigger id="reuse-source" className="w-full">
            <SelectValue placeholder={t('projectTeam.reuseChoose', 'Select on this host')} />
          </SelectTrigger>
          <SelectContent>
            {fromBot
              ? destinations.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.displayName} · {r.path}
                  </SelectItem>
                ))
              : candidates.map((b) => (
                  <SelectItem value={b.id} key={b.id}>
                    {repos.find((r) => r.id === b.teamRepoId)?.displayName} · {b.name} · {b.agent}
                  </SelectItem>
                ))}
          </SelectContent>
        </Select>
        {empty && (
          <p className="text-sm text-muted-foreground">
            {fromBot
              ? t('projectTeam.noTargets', 'No other project on this host.')
              : t(
                  'projectTeam.noSources',
                  'No project bots are available in other projects on this host.'
                )}
          </p>
        )}
        {choice && source && destination && bot && (
          <>
            <div className="space-y-1 rounded-md border p-3 text-sm">
              <p className="break-words">
                {source.displayName} → {destination.displayName}
              </p>
              <p className="break-words text-muted-foreground">
                {bot.agent} ·{' '}
                {effective?.model ?? t('projectTeam.defaultModelLabel', 'Default model')}
              </p>
            </div>
            <Label htmlFor="reuse-name">{t('projectTeam.botName', 'Project bot name')}</Label>
            <Input
              id="reuse-name"
              maxLength={64}
              value={name}
              onChange={(e) => rename(e.target.value)}
              disabled={busy}
            />
            {duplicate && (
              <p className="text-sm text-destructive" role="alert">
                {t('projectTeam.nameInUse', 'A bot already has this name. Choose another name.')}
              </p>
            )}
            <Label htmlFor="reuse-model">
              {t('projectTeam.modelOverride', 'Model override (optional)')}
            </Label>
            <Input
              id="reuse-model"
              maxLength={512}
              value={model}
              onChange={(e) => changeModel(e.target.value)}
              disabled={busy}
              placeholder={effective?.model}
            />
          </>
        )}
        <p className="text-sm text-muted-foreground">
          {t(
            'projectTeam.reuseScope',
            'Copy current duties, private skills and model once. Check that they are safe to share. Memory, conversations, permissions and project resources stay separate.'
          )}
        </p>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            {t('projectTeam.returnCancel', 'Cancel')}
          </Button>
          <Button disabled={!ready || busy} onClick={() => void save()}>
            {t('projectTeam.reuseAdd', 'Add to project')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
