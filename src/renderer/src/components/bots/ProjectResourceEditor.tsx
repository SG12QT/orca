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
      <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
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
        className="min-h-48"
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
