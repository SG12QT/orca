import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue
} from '@/components/ui/select'
import type { Bot } from '../../../../shared/bot-types'
import { seatFor, type ProjectTeam } from '../../../../shared/bots/project-team'
import type { Definition } from '../../../../shared/bots/team-workflow'

type Step = Definition['steps'][number]
export function WorkflowSteps({
  draft,
  set,
  team,
  bots
}: {
  draft: Definition
  set: (d: Definition) => void
  team?: ProjectTeam
  bots: readonly Bot[]
}) {
  const edit = (i: number, patch: Partial<Step>) =>
    draft && set({ ...draft, steps: draft.steps.map((s, n) => (i === n ? { ...s, ...patch } : s)) })
  return (
    <>
      {draft.steps.map((step, i) => (
        <div key={`step-${i}`} className="space-y-2 rounded-lg border p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">步骤 {i + 1}</span>
            <Input
              className="min-w-32 flex-1"
              aria-label={`步骤名称 ${i + 1}`}
              maxLength={160}
              placeholder="步骤名称"
              value={step.title}
              onChange={(e) => edit(i, { title: e.target.value })}
            />
            <Select value={step.botId} onValueChange={(botId) => edit(i, { botId })}>
              <SelectTrigger aria-label={`执行人 ${i + 1}`} className="max-w-60">
                <SelectValue placeholder="选择执行人" />
              </SelectTrigger>
              <SelectContent>
                {bots.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name} · {seatFor(team, b.id).role}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {draft.steps.length > 1 && (
              <Button
                size="xs"
                variant="ghost"
                aria-label={`移除步骤 ${i + 1}`}
                onClick={() =>
                  set({
                    ...draft,
                    steps: draft.steps
                      .filter((_, n) => n !== i)
                      .map((s) => ({
                        ...s,
                        dependsOn: s.dependsOn
                          .filter((d) => d !== i + 1)
                          .map((d) => (d > i + 1 ? d - 1 : d))
                      }))
                  })
                }
              >
                <Trash2 />
              </Button>
            )}
          </div>
          <Textarea
            aria-label={`任务说明 ${i + 1}`}
            rows={2}
            maxLength={3000}
            placeholder="任务说明、交付物和验收标准"
            value={step.detail}
            onChange={(e) => edit(i, { detail: e.target.value })}
          />
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5">
              <Checkbox
                checked={!!step.checkpoint}
                onCheckedChange={(v) => edit(i, { checkpoint: v === true })}
              />
              人工验收后放行
            </label>
            {i > 0 && <span className="text-muted-foreground">前置步骤 · 不选即可并行</span>}
            {draft.steps.slice(0, i).map((p, n) => (
              <label key={n + 1} className="flex max-w-48 items-center gap-1">
                <Checkbox
                  checked={step.dependsOn.includes(n + 1)}
                  onCheckedChange={(v) =>
                    edit(i, {
                      dependsOn: v
                        ? [...step.dependsOn, n + 1]
                        : step.dependsOn.filter((d) => d !== n + 1)
                    })
                  }
                />
                <span className="truncate">
                  #{n + 1} {p.title}
                </span>
              </label>
            ))}
          </div>
        </div>
      ))}
    </>
  )
}
