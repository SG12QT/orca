import { useEffect, useRef, useState } from 'react'
import { botRefKey } from '@/lib/bot-hosts'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import { remoteRoster, isRelayedWslBotHost, mixable } from './bot-group-members-dialog-roster'
import { TeamProfiles } from './TeamProfiles'
import { TeamRosterPicker } from './TeamRosterPicker'
import { MessagesSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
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
import { createBot, refreshBotHost, useBots, useBotsEnabled } from '@/lib/bot-catalog'
import { refreshBotHostGroups, useBotGroups } from '@/lib/bot-group-list'
import { callBotGroupRpc } from '@/lib/bot-group-rpc'
import { callBotRpc } from '@/lib/bot-hosts'
import { useAppStoreEntry } from '@/store/use-app-store-keys'
import { getRepoIdFromWorktreeId } from '../../../../shared/worktree/id'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import { sliceAtCodeUnitLimit } from '../../../../shared/text/surrogate-safe-text-slice'
import { botErrorText } from './bot-presentation'
import { openCreatedBotGroup } from './bot-create-open'
import type { TeamTarget } from './ProjectTeamMenu'

const roles = [
  { agent: 'codex', name: 'Codex' },
  { agent: 'antigravity', name: 'AGY' },
  { agent: 'opencode', name: 'OpenCode' }
] as const
type Role = (typeof roles)[number]['agent']

export default function ProjectTeamDialog({
  target,
  onClose
}: {
  target: TeamTarget
  onClose: () => void
}) {
  const t = useTranslate()
  const enabled = useBotsEnabled()
  const catalog = useBots(enabled)
  const bots = catalog.filter((bot) => bot.hostId === target.hostId)
  const groups = useBotGroups(enabled)
  const rows = useAppStoreEntry('worktreesByRepo', target.repoId ?? null)
  const workspaces = (rows ?? []).filter(
    (row) =>
      !row.isArchived && (!row.hostId || row.hostId === target.hostId) && row.id !== target.id
  )
  const [id, setId] = useState(target.id)
  const path = id === target.id ? target.path : workspaces.find((row) => row.id === id)?.path
  const rooms = groups.filter((g) => g.hostId === target.hostId && g.teamWorkspace?.id === id)
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [model, setModel] = useState('cannbot/DeepSeek-V4.1-Flash')
  const [picked, setPicked] = useState<string[]>([])
  const [fresh, setFresh] = useState<Role[]>([])
  const [derive, setDerive] = useState<string[]>([])
  const submitting = useRef(false)
  const suggested = `${sliceAtCodeUnitLimit(
    path?.split(/[\\/]/).findLast(Boolean) || 'Project',
    49
  )} · Agent Team`

  useEffect(() => {
    if (!enabled) {
      return
    }
    let alive = true
    void Promise.all([refreshBotHost(target.hostId), refreshBotHostGroups(target.hostId)])
      .then(() => {
        if (alive) {
          setLoaded(true)
        }
      })
      .catch((err: unknown) => {
        if (alive) {
          setError(botErrorText(err))
        }
      })
    return () => {
      alive = false
    }
  }, [enabled, target.hostId])

  const canMix = target.hostId === 'local' && !isPairedWebClientWindow()
  const candidates = catalog.filter(
    (bot) =>
      roles.some((role) => role.agent === bot.agent) &&
      (bot.hostId === target.hostId
        ? !bot.teamRepoId || bot.teamRepoId === getRepoIdFromWorktreeId(id)
        : canMix &&
          !bot.teamRepoId &&
          !bot.projectId &&
          mixable(bot.hostId) &&
          !isRelayedWslBotHost(bot.hostId))
  )
  const chosen = candidates.filter((b) => picked.includes(botRefKey(b)))
  const remote = chosen.filter((b) => b.hostId !== target.hostId)
  const included = [
    ...chosen
      .filter((b) => b.hostId === target.hostId)
      .map((b) => ({
        agent: b.agent,
        name: b.name,
        selected: derive.includes(b.id) && !b.teamRepoId && !b.projectId ? `derive:${b.id}` : b.id
      })),
    ...roles.filter((r) => fresh.includes(r.agent)).map((r) => ({ ...r, selected: 'new' }))
  ]
  const count = picked.length + fresh.length
  const ready =
    enabled &&
    loaded &&
    path &&
    chosen.length === picked.length &&
    included.length > 0 &&
    count >= 2 &&
    count <= 32

  function reportUpgrade() {
    setError(
      t(
        'projectTeam.upgrade',
        'Update Orca on the workspace host before creating a project discussion.'
      )
    )
    submitting.current = false
    setSaving(false)
  }
  async function save() {
    if (!ready || submitting.current) {
      return
    }
    submitting.current = true
    setSaving(true)
    setError(null)
    try {
      // Older servers strip unknown fields and would silently create an unbound group.
      const capabilities = await callBotRpc<{
        teamBotScopes?: boolean
        teamInheritance?: boolean
        teamRemoteDiscussion?: boolean
      }>(target, 'bots.groups.list', {})
      if (included.some((s) => s.selected.startsWith('derive:')) && !capabilities.teamInheritance) {
        throw new Error(
          t(
            'projectTeam.inheritUpgrade',
            'Update the project host before inheriting duties and skills.'
          )
        )
      }
      if (!capabilities.teamBotScopes || (remote.length && !capabilities.teamRemoteDiscussion)) {
        return reportUpgrade()
      }
      const remoteBots = remoteRoster(remote.map(botRefKey), catalog, undefined)
      const botIds: string[] = []
      const used = new Set(bots.map((bot) => bot.name.toLowerCase()))
      for (const seat of included) {
        const parentId = seat.selected.startsWith('derive:') ? seat.selected.slice(7) : undefined
        if (seat.selected !== 'new' && !parentId) {
          botIds.push(seat.selected)
          continue
        }
        const suffix = sliceAtCodeUnitLimit(
          (target.path.split(/[\\/]/).findLast(Boolean) || 'Project').replace(/\p{Cc}/gu, ''),
          38
        )
        const base = `${sliceAtCodeUnitLimit(seat.name, 22)} · ${suffix}`
        let label = base
        for (let n = 2; used.has(label.toLowerCase()); n++) {
          label = `${base} ${n}`
        }
        used.add(label.toLowerCase())
        const created = await createBot(target.hostId, {
          name: label,
          agent: seat.agent,
          forGroup: true,
          teamWorkspaceId: id,
          ...(parentId ? { teamParentId: parentId } : {}),
          ...(!parentId && seat.agent === 'opencode' && model.trim()
            ? { launch: { model: model.trim() } }
            : {})
        })
        if (
          created.teamRepoId !== getRepoIdFromWorktreeId(id) ||
          (parentId && created.teamParentId !== parentId)
        ) {
          return reportUpgrade()
        }
        setPicked((prev) => [
          ...prev.filter(
            (k) => !parentId || k !== botRefKey({ id: parentId, hostId: target.hostId })
          ),
          botRefKey(created)
        ])
        if (!parentId) {
          setFresh((prev) => prev.filter((a) => a !== seat.agent))
        }
        botIds.push(created.id)
      }
      const { group } = await callBotGroupRpc<{ group: BotGroup }>(target, 'bots.groups.create', {
        teamWorkspaceId: id,
        name: name.trim() || suggested,
        botIds,
        ...(remoteBots.length ? { remoteBots } : {})
      })
      if (group.teamWorkspace?.id !== id) {
        return reportUpgrade()
      }
      await refreshBotHostGroups(target.hostId).catch(() => undefined)
      onClose()
      openCreatedBotGroup(group)
    } catch (err) {
      setError(botErrorText(err))
      submitting.current = false
      setSaving(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) {
          onClose()
        }
      }}
    >
      <DialogContent scrollable className="max-h-[85vh]">
        <DialogHeader>
          <DialogTitle>{t('projectTeam.title', 'Project Agent Team')}</DialogTitle>
          <DialogDescription>
            {t(
              'projectTeam.description',
              'Members start in this workspace. All reply by default. Use @ to ask one member.'
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label>{t('projectTeam.workspace', 'Discussion workspace')}</Label>
          {workspaces.length > 0 && (
            <Select
              value={id}
              onValueChange={(next) => {
                setId(next)
                setPicked([])
                setDerive([])
                setFresh([])
              }}
              disabled={saving}
            >
              <SelectTrigger
                className="w-full"
                aria-label={t('projectTeam.workspace', 'Discussion workspace')}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={target.id}>{t('projectTeam.root', 'Project root')}</SelectItem>
                {workspaces.map((row) => (
                  <SelectItem key={row.id} value={row.id}>
                    {row.displayName || row.path}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <p className="break-all rounded-md bg-muted px-3 py-2 font-mono text-xs">
            {path ?? t('projectTeam.gone', 'Workspace unavailable')}
          </p>
          {rooms.map((room) => (
            <Button
              key={room.id}
              variant="outline"
              size="sm"
              disabled={saving}
              className="w-full justify-start"
              onClick={() => {
                onClose()
                openCreatedBotGroup(room)
              }}
            >
              <MessagesSquare className="size-4" />
              <span className="truncate">
                {t('projectTeam.open', 'Open {{name}}', { name: room.name })}
              </span>
            </Button>
          ))}
        </div>
        <div className="space-y-2">
          <Label htmlFor="team-room-name">{t('projectTeam.name', 'New discussion name')}</Label>
          <Input
            id="team-room-name"
            disabled={saving}
            value={name}
            maxLength={64}
            placeholder={suggested}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        {enabled && !loaded && !error && (
          <p role="status" className="text-sm text-muted-foreground">
            {t('projectTeam.loading', 'Loading members and discussions…')}
          </p>
        )}
        {enabled && loaded && (
          <div className="space-y-3">
            {!isPairedWebClientWindow() && (
              <TeamProfiles hostId={target.hostId} busy={saving} setBusy={setSaving} />
            )}
            <TeamRosterPicker
              bots={candidates}
              hostId={target.hostId}
              saving={saving}
              picked={picked}
              setPicked={setPicked}
              derive={derive}
              setDerive={setDerive}
            />
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">
                {t('projectTeam.newMember', 'Create a project bot')}
              </span>
              {roles.map(({ agent, name: label }) => (
                <Button
                  key={agent}
                  size="xs"
                  disabled={saving}
                  variant={fresh.includes(agent) ? 'secondary' : 'outline'}
                  aria-pressed={fresh.includes(agent)}
                  onClick={() =>
                    setFresh((old) =>
                      old.includes(agent) ? old.filter((a) => a !== agent) : [...old, agent]
                    )
                  }
                >
                  {label}
                </Button>
              ))}
            </div>
            {fresh.includes('opencode') && (
              <Input
                value={model}
                disabled={saving}
                maxLength={512}
                aria-label={t('projectTeam.model', 'OpenCode model ID (optional)')}
                onChange={(e) => setModel(e.target.value)}
              />
            )}
            <p className="text-xs text-muted-foreground">
              {count}/32 ·{' '}
              {t(
                'projectTeam.note',
                'Choose at least two. Project bots work across this project’s workspaces. Reusing a global bot keeps its model, with separate skills and memory here.'
              )}
            </p>
          </div>
        )}
        {!enabled && (
          <p>{t('projectTeam.disabled', 'Enable Bots in settings to create a discussion.')}</p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={onClose}>
            {t('bots.groups.cancel', 'Cancel')}
          </Button>
          <Button disabled={!ready || saving} onClick={() => void save()}>
            {saving
              ? t('bots.groups.saving', 'Saving…')
              : t('projectTeam.create', 'Create discussion')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
