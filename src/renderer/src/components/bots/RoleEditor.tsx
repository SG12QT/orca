import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'
import {
  dependencies,
  entryKey,
  risks,
  sameItem,
  type PackageItem,
  type RolePackage
} from '../../../../shared/bots/role-package'
import { kinds, manage, normalize } from './role-client'
import { botErrorText } from './bot-presentation'

type Props = {
  initial?: PackageItem
  pack?: RolePackage
  catalog: RolePackage[]
  busy: boolean
  lock: (v: boolean) => void
  saved: (r: RolePackage) => Promise<void>
}
const blank: PackageItem = { kind: 'knowledge', title: '', content: '', source: '' }
export function RoleEditor({ initial, pack, catalog, busy, lock, saved }: Props) {
  const [role, name] = useState(pack?.role ?? '')
  const [item, set] = useState(initial ?? blank)
  const [confirmed, check] = useState(false)
  const [changes, stage] = useState<PackageItem[]>()
  const [deps, requirement] = useState<RolePackage['requires']>()
  const [error, fail] = useState('')
  const versions = catalog.filter((p) => normalize(p.role) === normalize(role))
  const previous = versions[0]
  const requires = deps ?? previous?.requires ?? []
  const base = changes ?? previous?.items ?? []
  const body = {
    ...item,
    title: item.title.trim(),
    content: item.content.trim(),
    source: item.source.trim()
  }
  const prior = base.find((i) => entryKey(i) === entryKey(body))
  const duplicate = base.find((i) => normalize(i.content) === normalize(body.content))
  const same = prior && sameItem(prior, body)
  const valid = !!(body.title && body.content && body.source)
  const edited = valid
    ? prior
      ? base.map((i) => (i === prior ? body : i))
      : [...base, body]
    : base
  const problem = risks(item)
  const ready =
    role.trim() &&
    edited.length &&
    (valid || (!initial && !body.title && !body.content && !body.source)) &&
    !problem.secret
  const notes = Array.from(
    new Set(
      catalog
        .filter((p) =>
          p.items.some(
            (i) =>
              normalize(i.content) === normalize(body.content) || entryKey(i) === entryKey(body)
          )
        )
        .map((p) => p.role)
    )
  )
  function update(change: Partial<PackageItem>) {
    set({ ...item, ...change })
    check(false)
    fail('')
  }
  async function publish() {
    if (!ready || !confirmed || busy) {
      return
    }
    lock(true)
    check(false)
    fail('')
    try {
      const result = await manage<RolePackage>('local', {
        op: 'release',
        role: role.trim(),
        items: edited,
        requires,
        base: previous?.version ?? 0,
        reviewed: true
      })
      toast.success(`已发布 ${result.role} v${result.version}，未分发到主机`)
      try {
        await saved(result)
      } catch {
        fail('版本已发布，来源状态未回写，请刷新核对，勿重复提交')
      }
    } catch (e) {
      fail(botErrorText(e))
    } finally {
      lock(false)
    }
  }
  return (
    <div className="space-y-3">
      <Label htmlFor="role-name">
        全局角色 · {previous ? `v${previous.version} → v${previous.version + 1}` : '首次发布'}
      </Label>
      <Input
        id="role-name"
        disabled={busy}
        placeholder="例如：技术研究员"
        maxLength={80}
        value={role}
        onChange={(e) => {
          name(e.target.value)
          check(false)
          stage(undefined)
          requirement(undefined)
        }}
      />
      {initial && (
        <div className="flex flex-wrap gap-1">
          {Array.from(new Set(catalog.map((v) => v.role))).map((r) => (
            <Button
              key={r}
              size="xs"
              variant="outline"
              disabled={busy}
              onClick={() => {
                name(r)
                check(false)
                stage(undefined)
                requirement(undefined)
              }}
            >
              {r}
            </Button>
          ))}
        </div>
      )}
      {previous && (
        <details className="rounded-md border p-3">
          <summary className="cursor-pointer">
            已有能力 {base.length} · 历史版本 {versions.length}
          </summary>
          {base.map((row) => (
            <div key={entryKey(row)} className="mt-2 flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate">
                {kinds[row.kind]} · {row.title}
              </span>
              {!initial && (
                <>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      set(row)
                      check(false)
                    }}
                  >
                    编辑
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => {
                      stage(base.filter((i) => i !== row))
                      set(blank)
                      check(false)
                    }}
                  >
                    移除
                  </Button>
                </>
              )}
            </div>
          ))}
          {versions.map((v) => (
            <details key={v.version} className="mt-3">
              <summary className="cursor-pointer">
                v{v.version} · {new Date(v.at).toLocaleString()}
              </summary>
              <pre className="whitespace-pre-wrap break-words text-xs">
                {JSON.stringify(v.items, null, 2)}
              </pre>
              {!initial && v !== previous && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    stage(v.items)
                    requirement(v.requires)
                    set(blank)
                    check(false)
                  }}
                >
                  载入旧版，待确认重新发布
                </Button>
              )}
            </details>
          ))}
        </details>
      )}
      <div className="flex flex-wrap gap-1">
        {(Object.keys(kinds) as PackageItem['kind'][]).map((k) => (
          <Button
            key={k}
            size="sm"
            disabled={busy}
            variant={body.kind === k ? 'secondary' : 'ghost'}
            onClick={() => update({ kind: k })}
          >
            {kinds[k]}
          </Button>
        ))}
      </div>
      <Input
        aria-label="能力标题"
        placeholder="能力标题"
        disabled={busy}
        maxLength={120}
        value={item.title}
        onChange={(e) => update({ title: e.target.value })}
      />
      <Textarea
        aria-label="能力内容"
        placeholder={
          item.kind === 'workflow'
            ? '每行一个步骤，最多 12 步'
            : '通用结论、适用条件、反例及复现方法'
        }
        disabled={busy}
        rows={6}
        maxLength={6000}
        value={item.content}
        onChange={(e) => update({ content: e.target.value })}
      />
      <Input
        aria-label="验证依据"
        placeholder="来源或验证依据，移除内部路径和账号信息"
        disabled={busy}
        maxLength={400}
        value={item.source}
        onChange={(e) => update({ source: e.target.value })}
      />
      {problem.secret && (
        <p role="alert" className="text-destructive">
          疑似凭证，请先清除。
        </p>
      )}
      {(problem.local || problem.weak) && (
        <p className="text-destructive">可能含本地地址或未经验证的结论，请复核。</p>
      )}
      {notes.length > 0 && (
        <p className="text-muted-foreground">同名或相同内容出现在：{notes.join('、')}</p>
      )}
      {duplicate && (
        <p className="text-muted-foreground">内容与「{duplicate.title}」相同，请避免重复发布。</p>
      )}
      {prior && !same && (
        <div className="space-y-2 rounded-md border p-3">
          <p className="font-medium">同名冲突 · 发布将替换以下内容</p>
          <p className="whitespace-pre-wrap break-words">{prior.content}</p>
          <p>{prior.source}</p>
          <Button
            variant="outline"
            size="sm"
            disabled={busy || prior.content.length + 2 + body.content.length > 6000}
            onClick={() => update({ content: [prior.content, body.content].join('\n\n') })}
          >
            合并到草稿
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <span>主机依赖</span>
        {dependencies.map((dep) => (
          <Label key={dep} className="flex items-center gap-1">
            <Checkbox
              disabled={busy}
              checked={requires.includes(dep)}
              onCheckedChange={(on) => {
                check(false)
                requirement(on === true ? [...requires, dep] : requires.filter((d) => d !== dep))
              }}
            />
            {dep}
          </Label>
        ))}
      </div>
      <details>
        <summary className="cursor-pointer">待发布清单 · {edited.length} 项</summary>
        <pre className="whitespace-pre-wrap break-words text-xs">
          {JSON.stringify(edited, null, 2)}
        </pre>
      </details>
      <Label className="flex items-center gap-2">
        <Checkbox
          disabled={busy || !ready}
          checked={confirmed}
          onCheckedChange={(v) => check(v === true)}
        />
        我已核实证据、冲突和脱敏情况，确认保存到本机 All-in-One 全局角色库
      </Label>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <Button disabled={busy || !confirmed || !ready} onClick={() => void publish()}>
        确认发布版本
      </Button>
    </div>
  )
}
