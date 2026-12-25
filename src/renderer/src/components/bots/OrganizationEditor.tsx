import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Unit } from '../../../../shared/bots/leader-schema'
import type { Bot } from '../../../../shared/bot-types'
import { writeUnit, type Directory } from './organization-data'
import { botErrorText } from './bot-presentation'

type Position = Unit['positions'][number]
export function OrganizationEditor({
  directory,
  staff,
  initial,
  finish
}: {
  directory: Directory
  staff: Bot[]
  initial?: Unit
  finish: (u?: Unit) => void
}) {
  const [snapshot] = useState(directory)
  const [draft, set] = useState<Unit>(
    initial ?? {
      name: '',
      area: '',
      leader: '',
      positions: [],
      skills: [],
      policy: 'select',
      parallelism: 2
    }
  )
  const [error, tell] = useState('')
  const [busy, wait] = useState(false)
  const patch = (p: Partial<Unit>) => set({ ...draft, ...p })
  function adjust(id: string, partial: Partial<Position>) {
    patch({ positions: draft.positions.map((p) => (p.botId === id ? { ...p, ...partial } : p)) })
  }
  const skills = draft.skills ?? []
  async function save() {
    const parsed = Unit.safeParse(draft)
    if (!parsed.success) {
      tell('请填写团队名称、方向和岗位，选择至少两人并指定负责人，补全 Skill 名称和内容。')
      return
    }
    if (!initial && snapshot.library?.units.some((u) => u.name === parsed.data.name)) {
      tell('该主机上已有同名团队')
      return
    }
    wait(true)
    try {
      finish(await writeUnit(snapshot, parsed.data))
    } catch (e) {
      tell(botErrorText(e))
    } finally {
      wait(false)
    }
  }
  return (
    <fieldset disabled={busy} className="space-y-4 text-sm">
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          团队名称
          <Input
            maxLength={80}
            value={draft.name}
            onChange={(e) => patch({ name: e.target.value })}
          />
        </label>
        <label>
          技术方向
          <Input
            maxLength={200}
            value={draft.area}
            onChange={(e) => patch({ area: e.target.value })}
          />
        </label>
        <label>
          新项目并行上限
          <select
            className="mt-1 block w-full rounded-md border bg-background p-2"
            value={draft.parallelism ?? 2}
            onChange={(e) => patch({ parallelism: Number(e.target.value) })}
          >
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {n} 个任务
              </option>
            ))}
          </select>
        </label>
        <label>
          产物审查
          <select
            className="mt-1 block w-full rounded-md border bg-background p-2"
            value={draft.policy ?? 'select'}
            onChange={(e) => patch({ policy: e.target.value as Unit['policy'] })}
          >
            <option value="select">指定节点</option>
            <option value="all">全部审查</option>
            <option value="none">无需中间审查</option>
          </select>
        </label>
      </div>
      <h3 className="font-medium">成员与岗位 · {draft.positions.length}</h3>
      <p className="text-xs text-muted-foreground">
        复用本主机员工的模型、职责和
        Skill。已关联项目保留原有人员、分工和权限。下次对话会读取最新的团队知识和对应岗位补充。
      </p>
      {!staff.length && <p>请先在该主机配置智能体员工。</p>}
      {staff.map((bot) => {
        const id = bot.id
        const seat = draft.positions.find((p) => p.botId === id)
        return (
          <div className="space-y-2 border-b pb-3" key={id}>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={!!seat}
                  onChange={() =>
                    patch({
                      leader: draft.leader === id ? '' : draft.leader,
                      positions: seat
                        ? draft.positions.filter((p) => p.botId !== id)
                        : [...draft.positions, { botId: id, role: bot.name.slice(0, 48) }]
                    })
                  }
                />
                {bot.name}
              </label>
              {seat && (
                <>
                  <Input
                    className="max-w-48"
                    aria-label="岗位"
                    maxLength={48}
                    value={seat.role}
                    onChange={(e) => adjust(id, { role: e.target.value })}
                  />
                  <label>
                    <input
                      type="radio"
                      name="lead"
                      checked={draft.leader === id}
                      onChange={() => patch({ leader: id })}
                    />{' '}
                    负责人
                  </label>
                  {draft.leader !== id && (
                    <label>
                      <input
                        type="checkbox"
                        checked={!!seat.executor}
                        onChange={(e) => adjust(id, { executor: e.target.checked })}
                      />{' '}
                      可申请执行权限
                    </label>
                  )}
                </>
              )}
            </div>
            {seat && (
              <details>
                <summary className="cursor-pointer text-xs text-muted-foreground">
                  岗位职责与独立记忆
                </summary>
                <Textarea
                  className="mt-2"
                  placeholder="补充职责"
                  maxLength={1000}
                  value={seat.duty ?? ''}
                  onChange={(e) => adjust(id, { duty: e.target.value })}
                />
                <Textarea
                  className="mt-2"
                  placeholder="仅注入该团队中此岗位的上下文，勿填项目私有信息"
                  maxLength={1500}
                  value={seat.memory ?? ''}
                  onChange={(e) => adjust(id, { memory: e.target.value })}
                />
              </details>
            )}
          </div>
        )
      })}
      {draft.positions
        .filter((p) => !staff.some((b) => b.id === p.botId))
        .map((p) => (
          <Button
            key={p.botId}
            variant="outline"
            onClick={() => patch({ positions: draft.positions.filter((s) => s !== p) })}
          >
            移除失效岗位 · {p.role}
          </Button>
        ))}
      <label className="block">
        团队共享记忆
        <Textarea
          className="mt-2"
          maxLength={4500}
          placeholder="所有关联项目可见，只填写通用知识"
          value={draft.memory ?? ''}
          onChange={(e) => patch({ memory: e.target.value })}
        />
      </label>
      <h3>团队 Skill · 文本指引</h3>
      {skills.map((s, i) => (
        <div key={i} className="space-y-2">
          <div className="flex gap-2">
            <Input
              placeholder="Skill 名称"
              maxLength={80}
              value={s.name}
              onChange={(e) =>
                patch({ skills: skills.map((v) => (v === s ? { ...v, name: e.target.value } : v)) })
              }
            />
            <Button
              size="sm"
              variant="ghost"
              onClick={() => patch({ skills: skills.filter((v) => v !== s) })}
            >
              移除
            </Button>
          </div>
          <Textarea
            maxLength={3000}
            placeholder="输入工作步骤和适用条件"
            value={s.text}
            onChange={(e) =>
              patch({ skills: skills.map((v) => (v === s ? { ...v, text: e.target.value } : v)) })
            }
          />
        </div>
      ))}
      <Button
        size="sm"
        variant="outline"
        disabled={skills.length >= 8}
        onClick={() => patch({ skills: [...skills, { name: '', text: '' }] })}
      >
        添加 Skill
      </Button>
      <div className="sticky bottom-0 flex items-center gap-2 border-t bg-background py-3">
        <Button disabled={busy} onClick={() => void save()}>
          保存团队
        </Button>
        <Button variant="ghost" onClick={() => finish()}>
          取消
        </Button>
        <span role="alert" className="text-destructive">
          {error}
        </span>
      </div>
    </fieldset>
  )
}
