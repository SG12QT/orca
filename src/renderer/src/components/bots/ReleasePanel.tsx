import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem
} from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'
import {
  capabilityChanges,
  type CapabilitiesView,
  type CapabilityCommand,
  type Capability
} from '../../../../shared/bots/project-capabilities'

type Props = {
  data: CapabilitiesView
  busy: boolean
  run: (command: CapabilityCommand) => Promise<void>
}
export function ReleasePanel({ data, busy, run }: Props) {
  const t = useTranslate()
  const [mode, switchTo] = useState<'update' | 'global' | 'member'>('update')
  const [version, pick] = useState(0)
  const [keys, select] = useState<string[]>([])
  const [reviewed, approve] = useState(false)
  const global = data.global.at(-1)!
  const member = data.member.at(-1)!
  const scopes = {
    update: t('projectTeam.capSync', 'Select updates'),
    member: t('projectTeam.capMine', 'Project bot history'),
    global: t('projectTeam.capHistory', 'Global bot history')
  }
  const list = mode === 'global' ? data.global : data.member
  const current = mode === 'global' ? global : member
  const target = mode === 'update' ? global : list[version]
  const delta = capabilityChanges(current.items, target.items)
  const kinds = {
    knowledge: t('projectTeam.capKnowledge', 'Knowledge'),
    skill: 'Skill',
    workflow: 'Workflow',
    counterexample: '反例',
    duty: t('projectTeam.capDuty', 'Role guidance')
  }
  function card(item: Capability | undefined, heading: string) {
    return (
      <div className="min-w-0 space-y-1 rounded-md bg-muted/50 p-3">
        <p className="text-xs text-muted-foreground">{heading}</p>
        {item ? (
          <>
            <p className="whitespace-pre-wrap break-words">{item.content}</p>
            <p className="break-words text-xs text-muted-foreground">{item.source}</p>
          </>
        ) : (
          <span>—</span>
        )}
      </div>
    )
  }
  function action() {
    if (!reviewed) {
      return
    }
    const meta = { revision: data.revision, reviewed: true as const, parentId: data.parentId }
    approve(false)
    void run(
      mode === 'update'
        ? { ...meta, op: 'adopt', keys }
        : { ...meta, op: 'rollback', scope: mode, version }
    )
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1">
        {(Object.keys(scopes) as (keyof typeof scopes)[]).map((k) => (
          <Button
            size="sm"
            variant={mode === k ? 'secondary' : 'ghost'}
            key={k}
            disabled={busy}
            onClick={() => {
              switchTo(k)
              pick((k === 'global' ? global : member).version)
              select([])
              approve(false)
            }}
          >
            {scopes[k]}
          </Button>
        ))}
      </div>
      {mode === 'update' ? (
        <p className="text-muted-foreground">
          {t(
            'projectTeam.capPreserve',
            'Only selected changes affect this bot. Role files, private skills and project memory remain untouched.'
          )}
        </p>
      ) : (
        <Select
          disabled={busy}
          value={String(version)}
          onValueChange={(v) => {
            pick(Number(v))
            approve(false)
          }}
        >
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {list.toReversed().map((v) => (
              <SelectItem value={String(v.version)} key={v.version}>
                v{v.version} ·{' '}
                {v.at
                  ? new Date(v.at).toLocaleString()
                  : t('projectTeam.capInitial', 'Initial state')}{' '}
                · {v.items.length} {t('projectTeam.capCount', 'entries')}{' '}
                {v.version === current.version ? t('projectTeam.capActive', '(current)') : ''}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {mode !== 'update' && (
        <div className="space-y-2">
          {target.items.map((item) => (
            <details className="rounded-md border p-3" key={item.id}>
              <summary className="cursor-pointer break-words">
                {kinds[item.kind]} · {item.title}
              </summary>
              {card(item, `v${target.version}`)}
            </details>
          ))}
        </div>
      )}
      {!delta.length && (
        <p className="text-muted-foreground">
          {t('projectTeam.capNoDiff', 'No differences from the active version.')}
        </p>
      )}
      {delta.map((change) => (
        <article className="space-y-2 rounded-lg border p-3" key={change.key}>
          <div className="flex items-center gap-2">
            {mode === 'update' && (
              <Checkbox
                disabled={busy}
                aria-label={change.after?.title ?? change.before?.title}
                checked={keys.includes(change.key)}
                onCheckedChange={(on) => {
                  approve(false)
                  select((old) =>
                    on === true ? [...old, change.key] : old.filter((k) => k !== change.key)
                  )
                }}
              />
            )}
            <span className="text-xs text-muted-foreground">
              {!change.after
                ? t('projectTeam.capRemove', 'Remove')
                : !change.before
                  ? t('projectTeam.capNew', 'Add')
                  : t('projectTeam.capChange', 'Replace')}
            </span>
            <span className="break-words font-medium">
              {kinds[(change.after ?? change.before)!.kind]} ·{' '}
              {change.after?.title ?? change.before?.title}
            </span>
          </div>
          <div className="grid gap-2 @[640px]:grid-cols-2">
            {card(change.before, t('projectTeam.capBefore', 'Current'))}
            {card(change.after, t('projectTeam.capAfter', 'Proposed'))}
          </div>
        </article>
      ))}
      {delta.length > 0 && (
        <>
          <Label className="flex items-center gap-2">
            <Checkbox
              checked={reviewed}
              disabled={busy || (mode === 'update' && !keys.length)}
              onCheckedChange={(on) => approve(on === true)}
            />
            {mode === 'global'
              ? t(
                  'projectTeam.capRollGlobal',
                  'Confirm global rollback. Existing project bots will stay pinned.'
                )
              : t('projectTeam.capCheck', 'I reviewed the changes to this project bot.')}
          </Label>
          <Button
            disabled={!reviewed || busy || (mode === 'update' && !keys.length)}
            onClick={action}
          >
            {mode === 'update'
              ? t('projectTeam.capApply', 'Apply selection')
              : t('projectTeam.capRollback', 'Restore as a new version')}
          </Button>
        </>
      )}
    </div>
  )
}
