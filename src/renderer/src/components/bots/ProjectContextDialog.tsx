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
import { botErrorText } from './bot-presentation'

type Props = { group: BotGroup; bots: readonly Bot[] }
type Result = { teamContext?: ProjectContextView }
const upgrade = '请先升级项目所在主机的 Orca 服务端'

export function ProjectContextDialog({ group, bots }: Props) {
  const [scope, setScope] = useState('')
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
  }, [scope, id, hostId, botId])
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
      if (!result.teamContext) {
        throw new Error(upgrade)
      }
      change('')
    } catch (e) {
      setError(botErrorText(e))
    } finally {
      setSaving(false)
    }
  }
  return (
    <>
      <Button size="xs" variant="ghost" onClick={() => change('shared')}>
        <BookOpen />
        Skills 和记忆
      </Button>
      <Dialog
        open={!!scope}
        onOpenChange={(open) => {
          if (!open && !saving && !dirty) {
            change('')
          }
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>项目 Skills 和记忆</DialogTitle>
            <DialogDescription>
              同一主机、同一项目下的所有工作区共用。每次发言会读取项目共享内容和当前成员的配置。全局
              Bot 的 Home 记忆不会带入。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="project-context-scope">适用范围</Label>
            <Select value={scope} onValueChange={change} disabled={saving || dirty}>
              <SelectTrigger id="project-context-scope" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="shared">项目共享 · 全部成员</SelectItem>
                {bots.map((bot) => (
                  <SelectItem key={bot.id} value={bot.id}>
                    {bot.teamRepoId ? '项目 Bot' : '全局 Bot'} · {bot.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {dirty && <p className="text-xs text-muted-foreground">保存或取消修改后可切换范围。</p>}
          </div>
          {!draft && !error && <p role="status">正在读取项目配置…</p>}
          {draft && view && (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="project-memory">
                    {botId ? '成员在本项目的记忆' : '项目共享记忆'}
                  </Label>
                  <span className="text-xs text-muted-foreground">
                    {draft.memory.length} / 6000
                  </span>
                </div>
                <Textarea
                  id="project-memory"
                  rows={6}
                  value={draft.memory}
                  maxLength={6000}
                  disabled={saving}
                  placeholder="记录项目约定、已确认的结论或交接信息。请勿填写密钥。"
                  onChange={(e) => setDraft({ ...draft, memory: e.target.value })}
                />
                <p className="text-xs text-muted-foreground">
                  手动维护，保存后从下一轮生效。清空不会删除已有对话。成员可能在群里转述记忆。
                </p>
              </div>
              <div className="space-y-2">
                <div className="text-sm font-medium">
                  {botId ? '为此成员追加 Skills' : '项目共享 Skills'} · {draft.skills.length} / 32
                </div>
                <p className="break-all font-mono text-xs text-muted-foreground">
                  {group.teamWorkspace?.path}
                </p>
                <div className="max-h-44 space-y-2 overflow-y-auto">
                  {[...new Set([...view.available, ...draft.skills])].map((path) => {
                    const checked = draft.skills.includes(path)
                    return (
                      <Label key={path} className="flex items-start gap-2 font-normal">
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
                          {!view.available.includes(path) && '（此工作区不可用）'}
                        </span>
                      </Label>
                    )
                  })}
                  {!view.available.length && (
                    <p className="text-sm text-muted-foreground">
                      当前工作区未找到可选的 SKILL.md。
                    </p>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  从 .agents、.codex、.gemini、.opencode 和 .claude 的 skills 目录选择。Orca
                  仅提示当前工作区存在的选中路径。各 CLI 自行发现的技能仍由其自身配置控制。
                </p>
              </div>
            </>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={saving} onClick={() => change('')}>
              {dirty ? '放弃修改' : '关闭'}
            </Button>
            <Button disabled={!dirty || saving} onClick={() => void save()}>
              {saving ? '正在保存…' : '保存配置'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
