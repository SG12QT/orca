import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'
import type {
  CapabilitiesView,
  CapabilityBody,
  CapabilityCommand
} from '../../../../shared/bots/project-capabilities'
import type { ResourceReference } from '../../../../shared/bots/project-resources'

type Props = {
  data: CapabilitiesView
  form: CapabilityBody
  edit: (form: CapabilityBody) => void
  editing?: string
  cancel: () => void
  resources: ResourceReference[]
  busy: boolean
  run: (command: CapabilityCommand) => Promise<void>
  kinds: Record<CapabilityBody['kind'], string>
}
export function ComposeCapability({
  form,
  data,
  resources,
  busy,
  edit,
  editing,
  cancel,
  run,
  kinds
}: Props) {
  const t = useTranslate()
  const [input, source] = useState('')
  const inputs = [
    { label: t('projectTeam.capPersonal', 'Member memory'), text: data?.memberMemory },
    { label: t('projectTeam.capShared', 'Project memory'), text: data?.sharedMemory },
    ...resources.map((r) => ({ label: r.name, text: r.text }))
  ].filter((v) => v.text?.trim())

  const raw = inputs[Number(input || -1)]?.text
  return (
    <div className="space-y-3">
      <p className="text-muted-foreground">
        {t(
          'projectTeam.capHint',
          'Start with a blank draft or select project material. Extraction runs locally. Remove private details before approval.'
        )}
      </p>
      <Select value={input} onValueChange={source} disabled={busy || !inputs.length}>
        <SelectTrigger className="w-full">
          <SelectValue
            placeholder={
              inputs.length
                ? t('projectTeam.capPick', 'Select memory or resource')
                : t('projectTeam.capManual', 'No material yet. Write a draft below.')
            }
          />
        </SelectTrigger>
        <SelectContent>
          {inputs.map((v, i) => (
            <SelectItem key={i} value={String(i)}>
              {v.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {raw && (
        <div className="space-y-2 rounded-md border p-3">
          <div className="max-h-40 overflow-auto whitespace-pre-wrap break-words text-xs">
            {raw}
          </div>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() =>
              edit({
                ...form,
                content: [form.content, distill(raw)].filter(Boolean).join('\n').slice(0, 6000)
              })
            }
          >
            {t('projectTeam.capExtract', 'Append key points')}
          </Button>
        </div>
      )}
      <div className="flex flex-wrap gap-1">
        {(Object.keys(kinds) as CapabilityBody['kind'][]).map((k) => (
          <Button
            key={k}
            size="sm"
            variant={form.kind === k ? 'secondary' : 'ghost'}
            disabled={busy}
            onClick={() => edit({ ...form, kind: k })}
          >
            {kinds[k]}
          </Button>
        ))}
      </div>
      <Label htmlFor="cap-title">{t('projectTeam.capName', 'Title')}</Label>
      <Input
        id="cap-title"
        maxLength={120}
        value={form.title}
        disabled={busy}
        onChange={(e) => edit({ ...form, title: e.target.value })}
      />
      <Label htmlFor="cap-body">
        {t('projectTeam.capBody', 'Reusable conclusion, conditions and limits')}
      </Label>
      <Textarea
        id="cap-body"
        rows={7}
        maxLength={6000}
        value={form.content}
        disabled={busy}
        onChange={(e) => edit({ ...form, content: e.target.value })}
      />
      <Label htmlFor="cap-source">
        {t('projectTeam.capEvidence', 'Source or validation evidence')}
      </Label>
      <Input
        id="cap-source"
        maxLength={400}
        value={form.source}
        disabled={busy}
        onChange={(e) => edit({ ...form, source: e.target.value })}
      />
      <p className="text-xs text-muted-foreground">
        {t('projectTeam.capTextOnly', 'Text guidance only. No files are transferred or executed.')}
      </p>
      <Button
        disabled={busy || !form.title.trim() || !form.source.trim() || !form.content.trim()}
        onClick={() =>
          void run({ op: 'draft', revision: data.revision, body: form, replace: editing })
        }
      >
        {t('projectTeam.capSave', 'Save for review')}
      </Button>
      {editing && (
        <Button variant="ghost" disabled={busy} onClick={cancel}>
          {t('projectTeam.capCancel', 'Cancel edit')}
        </Button>
      )}
    </div>
  )
}
export function distill(raw: string) {
  const lines = Array.from(
    new Set(
      raw
        .split(/\r?\n|(?<=[。！？])/u)
        .map((s) => s.trim())
        .filter(
          (s) =>
            s.length >= 4 &&
            !/^(?:TEAM_DONE|\x60\x60\x60)|(?:password|secret|token|api[-_ ]?key|密钥|密码)\s*[:=：]/iu.test(
              s
            )
        )
    )
  )
  const key =
    /结论|验证|适用|原因|注意|避免|必须|建议|限制|方法|复现|result|verify|avoid|must|limit/iu
  return [...lines.filter((s) => key.test(s)), ...lines.filter((s) => !key.test(s))]
    .slice(0, 8)
    .join('\n')
    .slice(0, 3000)
}
