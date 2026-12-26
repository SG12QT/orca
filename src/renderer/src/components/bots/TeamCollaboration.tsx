import { useEffect, useState } from 'react'
import { UsersRound, FlaskConical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { callBotRpc } from '@/lib/bot-hosts'
import { getRepoIdFromWorktreeId } from '../../../../shared/worktree/id'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import type { Library, Unit } from '../../../../shared/bots/leader-schema'
import { commandTeam, runTasks } from '../../../../shared/bots/leader-engine'
import { candidates, recommendTeams, resolvePartners } from '../../../../shared/bots/team-routing'
import { uid } from './leader-demo'

function reasonLabels(reasons: string[]) {
  return [...new Set(reasons.map((w) => w.trim()))].slice(0, 3).join('、')
}
const drafts = new Map<string, string>()
const draftId = (g: BotGroup) => JSON.stringify([g.hostId, g.id])
export function rememberRequest(g: BotGroup, text: string) {
  if (!text.trim() || g.team?.office?.active) {
    return
  }
  const key = draftId(g)
  drafts.set(key, text)
  setTimeout(() => {
    if (drafts.get(key) === text) {
      drafts.delete(key)
    }
  }, 90000)
  window.dispatchEvent(new Event('orca:team-request'))
}
export function useTeamRequest(g: BotGroup, text: string, type: (s: string) => void) {
  const key = draftId(g)
  useEffect(() => {
    function receive() {
      const value = drafts.get(key)
      if (value) {
        drafts.delete(key)
        if (!text) {
          type(value)
        }
      }
    }
    receive()
    window.addEventListener('orca:team-request', receive)
    return () => window.removeEventListener('orca:team-request', receive)
  }, [key, text, type])
}

export function Recommend({
  units,
  request,
  change,
  choose,
  disabled
}: {
  units: Unit[]
  request: string
  change: (q: string) => void
  choose: (u: Unit) => void
  disabled: boolean
}) {
  const top = recommendTeams(request, units).slice(0, 3)
  return (
    <div className="space-y-2">
      <Input
        data-recommend-request
        aria-label="按需求推荐团队"
        maxLength={2400}
        disabled={disabled}
        value={request}
        onChange={(e) => change(e.target.value)}
        placeholder="描述需求，推荐牵头组和协作组…"
      />
      {request.trim() && (
        <div className="space-y-1" data-team-suggestions>
          {top.map(({ unit, reasons }, i) => (
            <button
              type="button"
              key={unit.id ?? unit.name}
              disabled={disabled}
              onClick={() => choose(unit)}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-muted"
            >
              <span className="text-muted-foreground">{i ? '可协作' : '建议牵头'}</span>
              <strong>{unit.name}</strong>
              <span className="ml-auto truncate text-muted-foreground">
                匹配 {reasonLabels(reasons)}
              </span>
            </button>
          ))}
          <p className="text-muted-foreground">
            {top.length
              ? '选组后打开负责人对话，需求仅填入空白输入框，等待你发送。'
              : '没有明确匹配，可从下方直接选择团队。'}
          </p>
        </div>
      )}
    </div>
  )
}

export function useCollaboration(
  group: BotGroup,
  bots: Bot[],
  text: string,
  enabled: boolean,
  onPreview: (preview: () => ReturnType<typeof commandTeam>) => void
) {
  const { id, hostId, team } = group
  const primary = team?.office?.unitId
  const workspace = group.teamWorkspace?.id
  const repo = workspace ? getRepoIdFromWorktreeId(workspace) : ''
  const [lib, load] = useState<Library>()
  const [error, tell] = useState('')
  const [manual, pick] = useState<string[]>()
  const [edit, open] = useState(false)
  const reset = () => {
    pick(undefined)
    open(false)
  }
  const [epoch, refresh] = useState(0)
  const revising = !team?.office?.active || runTasks(team).some((t) => t.status === 'draft')
  const active = enabled && !!primary && !!repo && revising
  useEffect(() => {
    pick(undefined)
    open(false)
  }, [id, hostId, primary])
  useEffect(() => {
    load(undefined)
    tell('')
    if (!active) {
      return
    }
    let alive = true
    const update = () => refresh((n) => n + 1)
    window.addEventListener('orca:organization-changed', update)
    void Promise.all([
      callBotRpc<Library>({ hostId }, 'bots.project.resources', { action: 'units' }),
      callBotRpc<{ teamCollaboration?: boolean }>({ hostId }, 'bots.groups.list', {})
    ])
      .then(([data, flags]) => {
        if (!alive) {
          return
        }
        if (!flags.teamCollaboration) {
          tell('请更新项目主机的 Orca 以启用跨组协作')
          return
        }
        load(data)
      })
      .catch(() => {
        if (alive) {
          tell('协作名录暂不可用')
        }
      })
    return () => {
      alive = false
      window.removeEventListener('orca:organization-changed', update)
    }
  }, [active, hostId, id, primary, epoch])
  const eligible = lib?.units.filter((u) => u.id && u.id !== primary) ?? []
  const options = eligible.filter((u) => team && candidates(u, team, bots, repo).length)
  const matches = recommendTeams(text, options)
  const valid = manual?.filter((k) => options.some((u) => u.id === k))
  const ids =
    valid ??
    matches
      .filter((m) => m.score >= 3)
      .slice(0, 2)
      .map((m) => m.unit.id!)
  const invite = active && lib && ids.length ? { version: lib.version, ids } : undefined
  const disabled = active && ((!lib && !error) || !!(manual && manual.length !== valid?.length))
  function preview() {
    if (!invite || !lib || !team?.office) {
      throw new Error('请先选择协作组')
    }
    const partners = resolvePartners(team, lib, invite, bots, repo)
    const clean = {
      ...team,
      tasks: [],
      office: { ...team.office, events: [], active: undefined, paused: false }
    }
    return commandTeam(clean, { op: 'say', text, invite }, uid, partners)
  }
  const controls = !active ? null : error ? (
    <div className="text-xs text-muted-foreground">
      {error} · 仅主组 <button onClick={() => refresh((n) => n + 1)}>重试</button>
    </div>
  ) : !lib ? (
    <p className="text-xs text-muted-foreground">读取可协作团队…</p>
  ) : !eligible.length ? null : (
    <div data-team-collaboration className="space-y-2 text-xs">
      <div className="flex flex-wrap items-center gap-1">
        <Button size="xs" variant="ghost" aria-expanded={edit} onClick={() => open(!edit)}>
          <UsersRound />
          {manual === undefined ? '智能推荐' : '手动选择'}
        </Button>
        {ids.map((k) => (
          <Button
            data-guest={k}
            key={k}
            size="xs"
            variant="secondary"
            title="本轮不邀请该组"
            onClick={() => pick(ids.filter((x) => x !== k))}
          >
            {options.find((u) => u.id === k)?.name} ×
          </Button>
        ))}
        {!ids.length && <span className="text-muted-foreground">仅主组 · 点击选择协作组</span>}
        {manual !== undefined && (
          <Button size="xs" variant="ghost" onClick={reset}>
            恢复推荐
          </Button>
        )}
        {invite && !!text.trim() && (
          <Button
            data-preview-routing
            size="xs"
            className="ml-auto"
            variant="outline"
            onClick={() => onPreview(preview)}
          >
            <FlaskConical />
            协作预演
          </Button>
        )}
      </div>
      {edit && (
        <div className="max-h-44 space-y-2 overflow-auto rounded-lg border p-3">
          <p className="text-muted-foreground">
            每轮最多邀请两组，由本项目已有成员提供审阅意见。确认计划后才派工。
          </p>
          {eligible.map((u) => {
            const selected = ids.includes(u.id!)
            const available = options.includes(u)
            const why = reasonLabels(matches.find((m) => m.unit === u)?.reasons ?? [])
            return (
              <label key={u.id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  disabled={!available || (!selected && ids.length >= 2)}
                  checked={selected}
                  onChange={() => pick(selected ? ids.filter((k) => k !== u.id) : [...ids, u.id!])}
                />
                {u.name}
                <span className="truncate text-muted-foreground">
                  {available ? (why ? `匹配 ${why}` : u.area) : '当前项目没有可用的共同岗位'}
                </span>
              </label>
            )
          })}
          <Button
            size="xs"
            variant="ghost"
            onClick={() => {
              pick([])
              open(false)
            }}
          >
            仅主组
          </Button>
        </div>
      )}
      {invite && (
        <p className="text-muted-foreground">
          拟邀请上述团队参与审阅，确认计划后派工，由主负责人汇总。
        </p>
      )}
    </div>
  )
  return { controls, invite, reset, disabled, preview }
}
