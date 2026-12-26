import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { areas, profiles, roles, type Notebook } from '../../../../shared/bots/pm-schema'
export function PmSettings({
  initial,
  global,
  busy,
  save
}: {
  initial: Notebook
  global: boolean
  busy: boolean
  save: (b: Notebook) => void
}) {
  const [book, set] = useState(initial)
  const enabled = book.enabled
  return (
    <fieldset disabled={busy} className="space-y-5">
      <label className="block">
        {global ? '全局目标' : '项目目标'}
        <textarea
          className="mt-2 block w-full rounded-lg border bg-background p-3"
          maxLength={1200}
          value={book.goal}
          onChange={(e) => set({ ...book, goal: e.target.value })}
        />
      </label>
      <label className="block">
        {global ? '全局偏好 · 用于所有项目的 PM 对话' : '项目记忆 · 仅用于当前项目的 PM 对话'}
        <textarea
          rows={4}
          className="mt-2 block w-full rounded-lg border bg-background p-3"
          maxLength={3000}
          value={book.notes}
          onChange={(e) => set({ ...book, notes: e.target.value })}
        />
      </label>
      {!global && (
        <>
          <h2 className="font-medium">可用能力</h2>
          <div className="flex flex-wrap gap-2">
            {areas.map((a) => (
              <Button
                key={a}
                size="sm"
                variant={enabled.includes(a) ? 'secondary' : 'outline'}
                aria-pressed={enabled.includes(a)}
                onClick={() =>
                  set({
                    ...book,
                    enabled: enabled.includes(a) ? enabled.filter((k) => k !== a) : [...enabled, a]
                  })
                }
              >
                {a}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap gap-3">
            {(['parallel', 'calls', 'tokenLimit'] as const).map((k, i) => (
              <label key={k} className="text-xs">
                {['最大并行数 1–4', '调用次数 1–64', 'Token 预算 0–1000 万'][i]}
                <input
                  type="number"
                  className="mt-2 block w-40 rounded-md border bg-background p-2"
                  value={book[k]}
                  onChange={(e) => set({ ...book, [k]: Number(e.target.value) })}
                />
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            每次派发单独计量，0 表示不限
            Token。达到已知用量上限后暂停新步骤，正在进行的调用可能超额。PM
            规划另计。更改配置后请重新规划。
          </p>
        </>
      )}
      <Button disabled={!enabled.length} onClick={() => save({ ...book, draft: undefined })}>
        保存设置
      </Button>
      <h2 className="border-t pt-4 font-medium">按需选用的角色模板</h2>
      <div className="divide-y">
        {roles.map((r) => (
          <div key={r} className="flex justify-between gap-2 py-2 text-xs">
            <span>
              {r} · {profiles[r].parent}
            </span>
            <span className="text-muted-foreground">
              {profiles[r].agent} · {profiles[r].model}
            </span>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        优先复用项目成员及其模型和 Skill。没有对应全局 Bot 时，使用模板创建项目成员。
      </p>
    </fieldset>
  )
}
