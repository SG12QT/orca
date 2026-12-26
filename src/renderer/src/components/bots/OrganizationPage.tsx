import { InstallLeads } from './InstallLeads'
import { supportsUnit } from '../../../../shared/bots/team-routing'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Plus, RefreshCw } from 'lucide-react'
import { useBots, openBotHomeTab } from '@/lib/bot-catalog'
import type { Unit } from '../../../../shared/bots/leader-schema'
import {
  ASC,
  bootstrapGroup,
  globalStaff,
  keyOf,
  notifyDirectory,
  useDirectory
} from './organization-data'
import { useBotHostLabels } from './use-bot-host-label'
import { StudioAvatar } from './StudioDesk'
import { OrganizationEditor } from './OrganizationEditor'
import { OrganizationWork } from './OrganizationWork'
import { project, usePulse } from './use-studio-pulse'
import { botErrorText } from './bot-presentation'
import { openCreatedBotGroup } from './bot-create-open'
import profiles from './team-profiles.json'

const tabs = ['概览', '负责人对话', '组织架构', '工作与负载', '团队知识', '配置']
export default function OrganizationPage({ target }: { target: readonly [string, string] }) {
  const dirs = useDirectory()
  const labels = useBotHostLabels(dirs.map((d) => d.hostId))
  const bots = useBots()
  const [host, selectHost] = useState(target[0] || 'local')
  const [key, select] = useState(target[1])
  const [page, show] = useState('概览')
  const [busy, wait] = useState(false)
  const [error, tell] = useState('')
  const [tick, setTick] = useState(0)
  const { hosts } = usePulse(tick)
  const h = dirs.find((d) => d.hostId === host)
  const staff = h ? globalStaff(bots, h.hostId) : []
  const units = h?.library?.units ?? []
  const creating = key === 'new'
  const unit = creating ? undefined : key ? units.find((u) => keyOf(u) === key) : units[0]
  const leader = staff.find((b) => b.id === unit?.leader)
  const pulse = hosts.find((p) => p.id === host)
  const teams =
    pulse?.teams.filter((p) => unit?.id && p.group.team?.office?.unitId === unit.id) ?? []
  const assisting =
    pulse?.teams.filter(
      (p) =>
        p.group.team?.office?.unitId !== unit?.id &&
        p.group.team?.tasks?.some((t) => supportsUnit(t, unit?.id))
    ) ?? []
  const related = [...teams, ...assisting]
  const tasks = related.flatMap((p) =>
    (p.group.team?.tasks ?? []).filter(
      (t) =>
        !t.superseded && (p.group.team?.office?.unitId === unit?.id || supportsUnit(t, unit?.id))
    )
  )
  const refresh = () => {
    notifyDirectory()
    setTick((n) => n + 1)
  }
  function pick(k: string) {
    select(k)
    tell('')
    show('概览')
  }
  function finish(u?: Unit) {
    pick(u ? keyOf(u) : creating ? '' : key)
  }
  async function bootstrap() {
    if (!h || busy) {
      return
    }
    wait(true)
    try {
      finish(await bootstrapGroup(h))
    } catch (e) {
      tell(botErrorText(e))
    } finally {
      wait(false)
    }
  }
  const available = profiles.every((p) => staff.some((b) => b.name === p.name))
  const missing = pulse?.error ?? (!pulse ? '正在读取工作状态…' : '')
  return (
    <section data-organization-center className="mx-auto max-w-5xl space-y-5 p-6 text-sm">
      <header className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-xl font-semibold">组织管理</h1>
        <Button size="icon-sm" variant="ghost" title="刷新" onClick={refresh}>
          <RefreshCw />
        </Button>
        <Button size="sm" disabled={busy || !h?.library} onClick={() => pick('new')}>
          <Plus />
          新建研发组
        </Button>
      </header>
      <div className="flex flex-wrap items-center gap-1 border-b pb-3">
        {dirs.map((d) => (
          <Button
            data-org-host={d.hostId}
            key={d.hostId}
            size="sm"
            disabled={busy}
            variant={host === d.hostId ? 'secondary' : 'ghost'}
            onClick={() => {
              selectHost(d.hostId)
              pick('')
            }}
          >
            {d.hostId === 'local' ? '本机' : (labels.get(d.hostId) ?? '远端')}
          </Button>
        ))}
        <span data-staff-count={staff.length} className="ml-auto text-xs text-muted-foreground">
          {units.length} 支团队 · {staff.length} 名员工
        </span>
      </div>
      {h?.error && <p role="alert">{h.error}</p>}
      {!h && <p>主机未连接，请检查主机状态或切换主机。</p>}
      {h?.library && <InstallLeads key={h.hostId} h={h} />}
      {h && !h.library && !h.error && <p>读取团队中…</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {h?.library && (
        <>
          {!!units.length && (
            <div className="flex flex-wrap gap-2">
              {units.map((u) => (
                <Button
                  key={keyOf(u)}
                  disabled={busy}
                  size="sm"
                  variant={unit === u ? 'secondary' : 'outline'}
                  onClick={() => pick(keyOf(u))}
                >
                  {u.name}
                </Button>
              ))}
            </div>
          )}
          {!creating && !units.some((u) => u.name === ASC) && available && (
            <div className="space-y-2 rounded-xl border p-4">
              <p>
                复用 8 名研发员工，
                {staff.some((b) => b.name === '团队负责人')
                  ? '复用现有团队负责人'
                  : '新增团队负责人（Codex · gpt-6.3-astra）'}
                。仅配置 Orca，不启动任务。
              </p>
              <Button
                size="sm"
                data-bootstrap-ascend
                disabled={busy}
                onClick={() => void bootstrap()}
              >
                {busy ? '正在组建…' : '组建 AscendC 算子研发组'}
              </Button>
            </div>
          )}
          {!creating && !unit && !available && (
            <p className="text-muted-foreground">
              该主机暂无可展示的团队。可选择其他主机，或从本主机员工中组建研发组。
            </p>
          )}
          {creating && <h2 className="font-medium">新建研发组</h2>}
          {unit && (
            <div data-unit-ready={unit.name} className="space-y-4">
              <div className="flex items-center gap-3">
                <StudioAvatar actor={leader ?? { name: unit.name, id: unit.leader }} small />
                <div>
                  <h2 className="text-lg font-semibold">{unit.name}</h2>
                  <p className="text-muted-foreground">{unit.area}</p>
                </div>
              </div>
              <nav className="flex flex-wrap gap-1 border-b pb-2">
                {tabs.map((t) => (
                  <Button
                    key={t}
                    data-org-tab={t}
                    size="sm"
                    variant={page === t ? 'secondary' : 'ghost'}
                    onClick={() => show(t)}
                  >
                    {t}
                  </Button>
                ))}
              </nav>
              {page === '概览' && (
                <>
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                    {[
                      ['团队成员', unit.positions.length],
                      ['关联工作区', new Set(teams.map((p) => p.group.teamWorkspace?.id)).size],
                      ['执行中', tasks.filter((t) => t.status === 'running').length],
                      ['待验收', tasks.filter((t) => t.status === 'verify').length]
                    ].map(([title, n], i) => (
                      <div key={title} className="rounded-lg border p-4">
                        <p className="text-xs text-muted-foreground">{title}</p>
                        <p className="mt-2 text-2xl font-semibold">{missing && i ? '—' : n}</p>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-x-6 gap-y-2">
                    <span>负责人 · {leader?.name ?? '未找到'}</span>
                    <span>新项目并行上限 · {unit.parallelism ?? 2}</span>
                    <span>
                      产物审查 ·{' '}
                      {unit.policy === 'all'
                        ? '全部'
                        : unit.policy === 'none'
                          ? '关闭'
                          : '指定节点'}
                    </span>
                  </div>
                  <p className="text-muted-foreground">
                    在同一主机的项目下点击 Agent Team 右侧的
                    +，选择本组并关联。项目对话由负责人接收，内部协作记录留在项目中。
                  </p>
                </>
              )}
              {page === '组织架构' && (
                <div className="space-y-1">
                  {[...unit.positions]
                    .sort(
                      (a, b) => Number(b.botId === unit.leader) - Number(a.botId === unit.leader)
                    )
                    .map((s) => {
                      const b = staff.find((x) => x.id === s.botId)
                      return (
                        <div
                          key={s.botId}
                          className={
                            s.botId === unit.leader
                              ? 'rounded-lg bg-muted px-3'
                              : 'ml-6 border-l pl-6'
                          }
                        >
                          <div className="flex gap-3 py-3">
                            <StudioAvatar actor={b ?? { id: s.botId, name: s.role }} small />
                            <div>
                              <p className="font-medium">
                                {s.role} ·{' '}
                                {s.botId === unit.leader
                                  ? '沟通与调度'
                                  : s.executor
                                    ? '可申请执行'
                                    : '审阅'}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {b
                                  ? [b.name === s.role ? null : b.name, b.agent, b.launch?.model]
                                      .filter(Boolean)
                                      .join(' · ')
                                  : '员工已不可用'}
                              </p>
                              {s.duty && <p className="mt-1 text-xs">{s.duty}</p>}
                            </div>
                          </div>
                        </div>
                      )
                    })}
                </div>
              )}
              {page === '团队知识' && (
                <div className="space-y-4">
                  <h3 className="font-semibold">团队共享记忆</h3>
                  <p className="whitespace-pre-wrap">{unit.memory || '尚未填写'}</p>
                  <h3 className="font-semibold">团队 Skill · {unit.skills?.length ?? 0}</h3>
                  {unit.skills?.map((s, i) => (
                    <article key={i} className="space-y-2 rounded-lg border p-4">
                      <h4 className="font-medium">{s.name}</h4>
                      <p className="whitespace-pre-wrap">{s.text}</p>
                    </article>
                  ))}
                  <p className="text-muted-foreground">
                    可在配置中编辑。岗位记忆仅提供给对应成员。项目记录不会自动写入团队或全局。
                  </p>
                </div>
              )}
              {page === '负责人对话' && (
                <>
                  <Button
                    disabled={!leader}
                    onClick={() => {
                      if (leader) {
                        void openBotHomeTab(leader).catch((e) => tell(botErrorText(e)))
                      }
                    }}
                  >
                    单独咨询负责人
                  </Button>
                  <p className="text-muted-foreground">
                    单独咨询不带项目上下文。要安排工作，请选择下方项目，在负责人对话中交办。
                  </p>
                </>
              )}
              {['概览', '负责人对话', '工作与负载'].includes(page) && missing && <p>{missing}</p>}
              {['概览', '负责人对话'].includes(page) && !missing && (
                <div className="space-y-2">
                  <h3 className="font-medium">关联项目</h3>
                  {!!assisting.length && (
                    <Button variant="outline" onClick={() => show('工作与负载')}>
                      查看参与协作的 {assisting.length} 个讨论
                    </Button>
                  )}
                  {!teams.length && <p className="text-muted-foreground">暂无关联项目</p>}
                  {teams.map((p) => (
                    <Button
                      variant="outline"
                      className="w-full justify-start"
                      key={p.group.id}
                      onClick={() => openCreatedBotGroup(p.group)}
                    >
                      {project(p)} · {p.group.name}
                    </Button>
                  ))}
                </div>
              )}
              {page === '工作与负载' && !missing && (
                <OrganizationWork
                  teams={related}
                  unit={unit}
                  bots={bots.filter((b) => b.hostId === host)}
                  refresh={refresh}
                />
              )}
            </div>
          )}
          {(creating || (page === '配置' && unit)) && (
            <OrganizationEditor
              key={host + key}
              directory={h}
              staff={staff}
              initial={unit}
              finish={finish}
            />
          )}
        </>
      )}
    </section>
  )
}
