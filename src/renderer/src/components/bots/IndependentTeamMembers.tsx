import type { Dispatch, SetStateAction } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'

export const roles = [
  { agent: 'codex', name: 'Codex' },
  { agent: 'antigravity', name: 'AGY' },
  { agent: 'opencode', name: 'OpenCode' }
] as const
export type Role = (typeof roles)[number]['agent']

export function IndependentTeamMembers({
  saving,
  fresh,
  setFresh,
  model,
  setModel
}: {
  saving: boolean
  fresh: Role[]
  setFresh: Dispatch<SetStateAction<Role[]>>
  model: string
  setModel: (value: string) => void
}) {
  const t = useTranslate()
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-xs text-muted-foreground">
        {t('projectTeam.standalone', 'Create independent members without a parent')}
      </summary>
      <div className="my-2 flex flex-wrap items-center gap-2">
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
    </details>
  )
}
