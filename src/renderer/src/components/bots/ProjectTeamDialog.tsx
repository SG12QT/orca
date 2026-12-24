import { useEffect, useRef, useState } from 'react'
import { MessagesSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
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
  const bots = useBots(enabled).filter((bot) => bot.hostId === target.hostId)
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
  const [chosen, setChosen] = useState<Partial<Record<Role, string>>>({})
  const [excluded, setExcluded] = useState<Role[]>([])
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

  const seats = roles.map((role) => {
    const repoId = getRepoIdFromWorktreeId(id)
    const available = bots.filter(
      (bot) => bot.agent === role.agent && (!bot.teamRepoId || bot.teamRepoId === repoId)
    )
    const local = available.filter((bot) => bot.teamRepoId === repoId)
    const parent = available.find((b) => !b.teamRepoId && !b.projectId)
    const selected =
      chosen[role.agent] ??
      (local.length === 1 ? local[0].id : parent && !local.length ? `derive:${parent.id}` : 'new')
    return { ...role, available, selected }
  })
  const included = seats.filter(({ agent }) => !excluded.includes(agent))
  const ready =
    enabled &&
    loaded &&
    path &&
    included.length >= 2 &&
    included.every(
      ({ selected, available }) =>
        selected === 'new' ||
        available.some(
          (b) =>
            b.id === selected || (!b.teamRepoId && !b.projectId && `derive:${b.id}` === selected)
        )
    )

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
      const capabilities = await callBotRpc<{ teamBotScopes?: boolean }>(
        target,
        'bots.groups.list',
        {}
      )
      if (!capabilities.teamBotScopes) {
        return reportUpgrade()
      }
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
        const base = `${seat.name} · ${suffix}`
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
        setChosen((prev) => ({ ...prev, [seat.agent]: created.id }))
        botIds.push(created.id)
      }
      const { group } = await callBotGroupRpc<{ group: BotGroup }>(target, 'bots.groups.create', {
        teamWorkspaceId: id,
        name: name.trim() || suggested,
        botIds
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
            <Select value={id} onValueChange={setId} disabled={saving}>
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
            {seats.map(({ agent, name: label, available, selected }) => (
              <div className="space-y-2" key={agent}>
                <div className="flex items-center gap-2">
                  <Checkbox
                    id={`seat-${agent}`}
                    checked={!excluded.includes(agent)}
                    disabled={saving}
                    onCheckedChange={(checked) =>
                      setExcluded((prev) =>
                        checked ? prev.filter((v) => v !== agent) : [...prev, agent]
                      )
                    }
                  />
                  <Label htmlFor={`seat-${agent}`} className="w-24">
                    {label}
                  </Label>
                  <Select
                    value={selected}
                    disabled={saving || excluded.includes(agent)}
                    onValueChange={(value) => setChosen((prev) => ({ ...prev, [agent]: value }))}
                  >
                    <SelectTrigger className="min-w-0 flex-1" aria-label={label}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {available
                        .filter((bot) => !bot.teamRepoId && !bot.projectId)
                        .map((bot) => (
                          <SelectItem key={`derive:${bot.id}`} value={`derive:${bot.id}`}>
                            {t('projectTeam.derive', 'Derive project bot')} · {bot.name}
                          </SelectItem>
                        ))}
                      {available.map((bot) => (
                        <SelectItem key={bot.id} value={bot.id}>
                          {bot.teamRepoId
                            ? t('projectTeam.local', 'Project')
                            : t('projectTeam.global', 'Reuse global')}{' '}
                          · {bot.name}
                        </SelectItem>
                      ))}
                      <SelectItem value="new">
                        {t('projectTeam.newMember', 'Create a project bot')}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {agent === 'opencode' && selected === 'new' && !excluded.includes(agent) && (
                  <Input
                    value={model}
                    disabled={saving}
                    maxLength={512}
                    aria-label={t('projectTeam.model', 'OpenCode model ID (optional)')}
                    placeholder={t('projectTeam.model', 'OpenCode model ID (optional)')}
                    onChange={(event) => setModel(event.target.value)}
                  />
                )}
              </div>
            ))}
            <p className="text-xs text-muted-foreground">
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
