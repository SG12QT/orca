import { useState } from 'react'
import type { TeamTarget } from './ProjectTeamMenu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue
} from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'
export type Draft = { name: string; text: string; kind: string; id?: string }
// Drafts never leave this window. Preserve the original revision across navigation
// so returning to an old edit cannot overwrite newer bindings on the host.
const drafts = new Map<string, { value: Draft; revision: number }>()

export function useProjectResourceDraft(target: TeamTarget, revisionAtLoad: number | undefined) {
  const key = JSON.stringify([target.hostId, target.id])
  const [pending, setPending] = useState(() => drafts.get(key))
  const draft = pending?.value
  function edit(value?: Draft) {
    if (!value) {
      if (drafts.get(key) === pending) {
        drafts.delete(key)
      }
      setPending(undefined)
      return
    }
    const revision = pending?.revision ?? revisionAtLoad
    if (revision !== undefined) {
      const next = { value, revision }
      drafts.set(key, next)
      setPending(next)
    }
  }

  return { draft, edit, revision: pending?.revision }
}

export function Editor({
  draft,
  edit,
  busy,
  types
}: {
  draft: Draft
  edit: (draft: Draft) => void
  busy: boolean
  types: Record<string, string>
}) {
  const t = useTranslate()
  return (
    <>
      <div className="grid gap-3 @[640px]:grid-cols-[minmax(0,1fr)_9rem]">
        <div className="space-y-2">
          <Label htmlFor="ref-title">{t('projectTeam.titleField', 'Resource name')}</Label>
          <Input
            id="ref-title"
            autoFocus
            maxLength={256}
            disabled={busy}
            value={draft.name}
            onChange={(e) => edit({ ...draft, name: e.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="ref-type">{t('projectTeam.resourceType', 'Type')}</Label>
          <Select
            value={draft.kind}
            disabled={busy || !!draft.id}
            onValueChange={(kind) => edit({ ...draft, kind })}
          >
            <SelectTrigger id="ref-type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(types).map(([key, label]) => (
                <SelectItem key={key} value={key}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <Label htmlFor="ref-body">{t('projectTeam.bodyField', 'Text for this project')}</Label>
      <Textarea
        id="ref-body"
        className="min-h-48 flex-1 resize-none"
        maxLength={12000}
        value={draft.text}
        disabled={busy}
        onChange={(e) => edit({ ...draft, text: e.target.value })}
      />
      <p className="text-xs text-muted-foreground">
        {t(
          'projectTeam.localHint',
          'Text is shared with the teams in this project only. It is not published to the global library.'
        )}{' '}
        {draft.text.length}/12000
      </p>
    </>
  )
}
