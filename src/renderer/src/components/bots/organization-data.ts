import { useEffect, useState } from 'react'
import { useLiveBotHostIds } from '@/lib/bot-host-views'
import { callBotRpc } from '@/lib/bot-hosts'
import { createBot, refreshBotHost } from '@/lib/bot-catalog'
import type { Bot } from '../../../../shared/bot-types'
import type { Unit, Library } from '../../../../shared/bots/leader-schema'
import type { Host } from './use-studio-pulse'
import profiles from './team-profiles.json'
import { botErrorText } from './bot-presentation'

const refreshEvent = 'orca:organization-changed'
export const notifyDirectory = () => window.dispatchEvent(new Event(refreshEvent))
export type Directory = { hostId: Host; library?: Library; error?: string }
export const keyOf = (u: Unit) => u.id ?? u.name
export function useDirectory() {
  const live = useLiveBotHostIds(true)
  const [rows, update] = useState<Directory[]>([])
  const [epoch, tick] = useState(0)
  useEffect(() => {
    const refresh = () => tick((n) => n + 1)
    window.addEventListener(refreshEvent, refresh)
    const timer = setInterval(refresh, 45000)
    return () => {
      clearInterval(timer)
      window.removeEventListener(refreshEvent, refresh)
    }
  }, [])
  useEffect(() => {
    let active = true
    const ids = Array.from(new Set<Host>(['local', ...live]))
    update((prev) => ids.map((hostId) => prev.find((d) => d.hostId === hostId) ?? { hostId }))
    for (const hostId of ids) {
      function save(data: Directory) {
        if (active) {
          update((prev) => prev.map((row) => (row.hostId === hostId ? data : row)))
        }
      }
      void callBotRpc<Library>(
        { hostId },
        'bots.project.resources',
        { action: 'units' },
        { timeoutMs: 14000 }
      )
        .then((library) => save({ hostId, library }))
        .catch((e) => save({ hostId, error: botErrorText(e) }))
    }
    return () => {
      active = false
    }
  }, [epoch, live])
  return rows
}
export async function writeUnit(h: Directory, unit: Unit) {
  if (!h.library) {
    throw new Error('请等待团队名录加载完成')
  }
  const saved = await callBotRpc<Library>(h, 'bots.project.resources', {
    action: 'units',
    change: { version: h.library.version, operation: unit }
  })
  notifyDirectory()
  return saved.units[0]
}
export const ASC = 'AscendC 算子研发组'
const leadName = '团队负责人'
export const globalStaff = (bots: readonly Bot[], id: Host) =>
  bots.filter((b) => b.hostId === id && !b.teamRepoId && !b.projectId && !b.shareViewer)
export async function bootstrapGroup(h: Directory) {
  const status = await callBotRpc<{ teamOrganization?: boolean }>(h, 'bots.groups.list', {})
  if (!status.teamOrganization) {
    throw new Error('请先更新项目主机上的 Orca 服务')
  }
  const current = await callBotRpc<Library>(h, 'bots.project.resources', { action: 'units' })
  if (current.version !== h.library?.version || current.units.some((u) => u.name === ASC)) {
    throw new Error('名录有变化或团队已存在，请刷新')
  }
  const data = await callBotRpc<{ bots: Bot[] }>(h, 'bots.list', {})
  const roots = data.bots.filter((b) => !b.teamRepoId && !b.projectId && !b.shareViewer)
  const positions = profiles.map((p) => {
    const matches = roots.filter((b) => b.name === p.name)
    if (matches.length !== 1) {
      throw new Error(`请先在资源中心配置唯一的${p.name}`)
    }
    return {
      botId: matches[0].id,
      role: p.name,
      duty: p.does,
      executor: ['高级开发工程师', '开发工程师', '测试工程师'].includes(p.name)
    }
  })
  const found = roots.filter((b) => b.name === leadName)
  if (found.length > 1) {
    throw new Error('同名负责人不唯一，请手动选择')
  }
  const lead =
    found[0] ??
    (await createBot(h.hostId, {
      forGroup: true,
      name: leadName,
      agent: 'codex',
      permissionMode: 'ask',
      launch: { model: 'gpt-6.3-astra' },
      seed: {
        purpose: '负责研发组需求沟通、任务评估、分工调度和交付汇报。',
        does: '使用中文，先澄清需求、验收标准和授权，再按岗位和依赖规划。只负责协调与汇总，不直接修改项目、执行开发命令或替人审批。',
        watches: '技术风险、进度、变更范围、手工审查与返工。',
        reports: '提供结论、交付证据和未验证事项，遵守项目隔离，未经确认不得将项目知识提升到全局。'
      }
    }))
  await refreshBotHost(h.hostId)
  return writeUnit(h, {
    name: ASC,
    area: 'AscendC 算子开发、UT 排查、性能分析与质量验收',
    leader: lead.id,
    parallelism: 3,
    policy: 'select',
    positions: [
      {
        botId: lead.id,
        role: leadName,
        duty: '评估适配性与风险，规划并行步骤、审查点和交付证据，协调阻塞与返工。'
      },
      ...positions
    ],
    memory:
      '遵循当前项目约束。区分静态检查、编译、仿真和真实上板证据，未验证的项目明确标注。禁止把项目私有记录带入其他项目。',
    skills: [
      {
        name: '算子需求与分工',
        text: '先确认接口、形状、数据类型、目标芯片及验收条件，再安排技术调研和设计。涉及 SE、MDE、TSE 时遵循仓库规定的审查节点，未批准不得提前实现。'
      },
      {
        name: '构建与验证复核',
        text: '按架构确认源文件收集和注册条件，独立检查正例、边界与回归范围。交接时附环境、可复现步骤、结果和未覆盖项，不把模拟结果报告为真实执行。'
      }
    ]
  })
}
