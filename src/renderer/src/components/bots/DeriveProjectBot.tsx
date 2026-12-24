import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogHeader,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'
import { callBotRpc } from '@/lib/bot-hosts'
import { useBots, createBot } from '@/lib/bot-catalog'
import { botErrorText } from './bot-presentation'
import type { TeamTarget } from './ProjectTeamMenu'

export default function DeriveProjectBot({
  target,
  onClose
}: {
  target: TeamTarget
  onClose: () => void
}) {
  const t = useTranslate()
  const bots = useBots(true, 'roster').filter(
    (b) =>
      b.hostId === target.hostId &&
      !b.teamRepoId &&
      !b.projectId &&
      ['codex', 'antigravity', 'opencode'].includes(b.agent)
  )
  const [parentId, pick] = useState('')
  const [name, rename] = useState('')
  const [model, change] = useState('')
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const parent = bots.find((b) => b.id === parentId)
  async function save() {
    if (!parent || busy || !name.trim()) {
      return
    }
    wait(true)
    try {
      const features = await callBotRpc<{ teamInheritance?: boolean }>(
        target,
        'bots.groups.list',
        {}
      )
      if (!features.teamInheritance) {
        throw new Error(
          t(
            'projectTeam.inheritUpgrade',
            'Update the project host before inheriting duties and skills.'
          )
        )
      }
      const child = await createBot(target.hostId, {
        forGroup: true,
        teamWorkspaceId: target.id,
        teamParentId: parent.id,
        agent: parent.agent,
        name: name.trim(),
        ...(model.trim() ? { launch: { model: model.trim() } } : {})
      })
      if (child.teamParentId !== parent.id || child.teamRepoId !== target.repoId) {
        throw new Error(
          t(
            'projectTeam.upgrade',
            'Update Orca on the workspace host before creating a project discussion.'
          )
        )
      }
      onClose()
    } catch (e) {
      fail(botErrorText(e))
      wait(false)
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o && !busy) {
          onClose()
        }
      }}
    >
      <DialogContent scrollable>
        <DialogHeader>
          <DialogTitle>{t('projectTeam.derive', 'Derive project bot')}</DialogTitle>
          <DialogDescription>{target.path}</DialogDescription>
        </DialogHeader>
        <Label>{t('projectTeam.parent', 'Global bot on this host')}</Label>
        <Select
          value={parentId}
          onValueChange={(v) => {
            pick(v)
            change('')
          }}
          disabled={busy}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder={t('projectTeam.chooseParent', 'Choose a global bot')} />
          </SelectTrigger>
          <SelectContent>
            {bots.map((b) => (
              <SelectItem key={b.id} value={b.id}>
                {b.name} · {b.agent}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {!bots.length && (
          <p className="text-sm text-muted-foreground">
            {t(
              'projectTeam.noParents',
              'Create a global Codex, AGY or OpenCode bot on this host first.'
            )}
          </p>
        )}
        <Label htmlFor="project-bot-name">{t('projectTeam.botName', 'Project bot name')}</Label>
        <Input
          id="project-bot-name"
          maxLength={64}
          value={name}
          onChange={(e) => rename(e.target.value)}
          disabled={busy}
        />
        <Label htmlFor="project-bot-model">
          {t('projectTeam.modelOverride', 'Model override (optional)')}
        </Label>
        <Input
          id="project-bot-model"
          maxLength={512}
          value={model}
          onChange={(e) => change(e.target.value)}
          disabled={busy}
          placeholder={parent?.launch?.model}
        />
        <p className="text-sm text-muted-foreground">
          {t(
            'projectTeam.inherit',
            'Duties and private skills are copied once. Memory, permissions and conversations stay separate. Leave the model blank to follow the global bot for new sessions.'
          )}
        </p>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button disabled={busy || !parent || !name.trim()} onClick={() => void save()}>
            {t('projectTeam.derive', 'Derive project bot')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
