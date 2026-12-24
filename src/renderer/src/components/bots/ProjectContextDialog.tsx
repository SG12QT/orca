import { useTranslate } from '@/i18n/use-translate'
import { useEffect, useState } from 'react'
import { BookOpen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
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
  SelectContent,
  SelectTrigger,
  SelectValue,
  SelectItem
} from '@/components/ui/select'
import { callBotRpc } from '@/lib/bot-hosts'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import type { ProjectContextView, TeamContext } from '../../../../shared/bots/project-team-context'
import { KnowledgeReview } from './KnowledgeReview'
import { botErrorText } from './bot-presentation'

type Props = { group: BotGroup; bots: readonly Bot[]; onSaved?: () => void; onBack?: () => void }
type Result = { teamContext?: ProjectContextView }
export function ProjectContextDialog({ group, bots, onSaved, onBack }: Props) {
  const t = useTranslate()
  const upgrade = t(
    'projectTeam.upgradeContext',
    'Update Orca on the project host to manage skills and memory.'
  )

  const [scope, setScope] = useState(onBack ? 'shared' : '')
  const [view, setView] = useState<ProjectContextView>()
  const [draft, setDraft] = useState<TeamContext>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const { id, hostId } = group
  const botId = scope === 'shared' ? undefined : scope
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(view?.value)
  function change(next: string) {
    setView(undefined)
    setDraft(undefined)
    setError('')
    setScope(next)
  }
  useEffect(() => {
    if (!scope) {
      return
    }
    let live = true
    void callBotRpc<Result>({ hostId }, 'bots.groups.read', { groupId: id, teamContext: { botId } })
      .then((result) => {
        if (!live) {
          return
        }
        if (!result.teamContext) {
          throw new Error(upgrade)
        }
        setView(result.teamContext)
        setDraft(result.teamContext.value)
      })
      .catch((e: unknown) => {
        if (live) {
          setError(botErrorText(e))
        }
      })
    return () => {
      live = false
    }
  }, [scope, id, hostId, botId, upgrade])
  async function save() {
    if (!draft || saving) {
      return
    }
    setSaving(true)
    setError('')
    try {
      const result = await callBotRpc<Result>(group, 'bots.groups.update', {
        groupId: id,
        revision: group.revision,
        teamContext: { botId, value: draft }
      })
      if (result.teamContext) {
        onSaved?.()
        change('')
      } else {
        setError(upgrade)
      }
    } catch (e) {
      setError(botErrorText(e))
    }
    setSaving(false)
  }
  const title = t('projectTeam.contextTitle', 'Project skills and memory')
  const help = t(
    'projectTeam.contextHelp',
    'Workspaces in this project on this host share these settings. Each turn reads shared context and the current member’s settings. Global Bot Home memory stays separate.'
  )
  const fields = (
    <>
      {' '}
      <div className="space-y-2">
        <Label htmlFor="project-context-scope">{t('projectTeam.scope', 'Scope')}</Label>
        <Select value={scope} onValueChange={change} disabled={saving || dirty}>
          <SelectTrigger id="project-context-scope" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="shared">
              {t('projectTeam.shared', 'Project · All members')}
            </SelectItem>
            {bots.map((bot) => (
              <SelectItem key={bot.id} value={bot.id}>
                {bot.teamRepoId
                  ? t('projectTeam.projectBot', 'Project bot')
                  : t('projectTeam.globalBot', 'Global bot')}{' '}
                · {bot.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {dirty && (
          <p className="text-xs text-muted-foreground">
            {t('projectTeam.pending', 'Save or discard your changes before switching scope.')}
          </p>
        )}
      </div>
      {!draft && !error && (
        <p role="status">{t('projectTeam.reading', 'Loading project settings…')}</p>
      )}
      {draft && view && (
        <>
          <div className="space-y-2">
            {view.inherited && (
              <details className="space-y-2 rounded-md border p-3 text-sm">
                <summary className="cursor-pointer">
                  {t('projectTeam.inherited', 'Project duties and private skills')} ·{' '}
                  {view.inherited.skills.length}
                </summary>
                <p className="whitespace-pre-wrap break-words">{view.inherited.duties}</p>
                <ul className="text-xs text-muted-foreground">
                  {view.inherited.skills.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              </details>
            )}
            <div className="flex items-center justify-between">
              <Label htmlFor="project-memory">
                {botId
                  ? t('projectTeam.personalMemory', 'Member memory in this project')
                  : t('projectTeam.sharedMemory', 'Shared project memory')}
              </Label>
              <span className="text-xs text-muted-foreground">{draft.memory.length} / 6000</span>
            </div>
            <Textarea
              id="project-memory"
              rows={6}
              value={draft.memory}
              maxLength={6000}
              disabled={saving}
              placeholder={t(
                'projectTeam.memoryHint',
                'Add project conventions, decisions or handoff notes. Keep secrets out of this field.'
              )}
              onChange={(e) => setDraft({ ...draft, memory: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">
              {t(
                'projectTeam.memoryHelp',
                'Edit manually. Changes apply from the next turn. Clearing memory preserves earlier messages. Members may repeat notes in the room.'
              )}
            </p>
            {!dirty && (
              <KnowledgeReview key={scope + view.value.revision} text={view.value.memory} />
            )}
          </div>
          <div className="space-y-2">
            <div className="text-sm font-medium">
              {botId
                ? t('projectTeam.moreSkills', 'Additional member skills')
                : t('projectTeam.sharedSkills', 'Shared project skills')}{' '}
              · {draft.skills.length} / 32
            </div>
            <p className="break-all font-mono text-xs text-muted-foreground">
              {group.teamWorkspace?.path}
            </p>
            <div className="max-h-44 space-y-2 overflow-y-auto scrollbar-sleek">
              {[...new Set([...view.available, ...draft.skills])].map((path) => {
                const checked = draft.skills.includes(path)
                return (
                  <Label key={path} variant="dialog" className="items-start">
                    <Checkbox
                      checked={checked}
                      disabled={saving || (!checked && draft.skills.length >= 32)}
                      onCheckedChange={(on) =>
                        setDraft({
                          ...draft,
                          skills: on
                            ? [...draft.skills, path]
                            : draft.skills.filter((p) => p !== path)
                        })
                      }
                    />
                    <span className="break-all font-mono text-xs">
                      {path}
                      {!view.available.includes(path) &&
                        t('projectTeam.missingSkill', '(Unavailable in this workspace)')}
                    </span>
                  </Label>
                )
              })}
              {!view.available.length && (
                <p className="text-sm text-muted-foreground">
                  {t('projectTeam.emptySkills', 'No SKILL.md files found in this workspace.')}
                </p>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {t(
                'projectTeam.skillHelp',
                'Select from skills folders under .agents, .codex, .gemini, .opencode and .claude. Orca lists selected paths present in this workspace. Each CLI controls its own skill discovery.'
              )}
            </p>
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  )
  const actions = (
    <>
      <Button variant="outline" disabled={saving} onClick={onBack ?? (() => change(''))}>
        {dirty ? t('projectTeam.discard', 'Discard changes') : t('projectTeam.close', 'Close')}
      </Button>
      <Button disabled={!dirty || saving} onClick={() => void save()}>
        {saving
          ? t('projectTeam.saving', 'Saving…')
          : t('projectTeam.saveContext', 'Save settings')}
      </Button>
    </>
  )
  if (onBack) {
    return (
      <div className="mx-auto w-full max-w-3xl space-y-5">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{help}</p>
        {fields}
        <div className="flex justify-end gap-2 border-t pt-4">{actions}</div>
      </div>
    )
  }
  return (
    <>
      <Button size="xs" variant="ghost" onClick={() => change('shared')}>
        <BookOpen />
        {t('projectTeam.context', 'Skills and memory')}
      </Button>
      <Dialog
        open={!!scope}
        onOpenChange={(open) => {
          if (!open && !saving && !dirty) {
            change('')
          }
        }}
      >
        <DialogContent scrollable className="max-h-[85vh]">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{help}</DialogDescription>
          </DialogHeader>
          {fields}
          <DialogFooter>{actions}</DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
