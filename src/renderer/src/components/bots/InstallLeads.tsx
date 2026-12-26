import { useState, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { callBotRpc } from '@/lib/bot-hosts'
import { createBot, refreshBotHost } from '@/lib/bot-catalog'
import type { Bot } from '../../../../shared/bot-types'
import type { Library } from '../../../../shared/bots/leader-schema'
import { notifyDirectory, type Directory, ASC } from './organization-data'
import { botErrorText } from './bot-presentation'
const roster = new Map([
  [ASC, '算子研发负责人'],
  ['PyPTO 研究组', 'PyPTO 研究负责人'],
  ['算子问题定位与修复组', '问题修复负责人'],
  ['算子测试与兼容性组', '测试兼容负责人'],
  ['算子性能优化组', '性能优化负责人'],
  ['代码与 PR 审查组', '代码审查负责人'],
  ['知识与 Skill 研究组', '知识研究负责人']
])
function modelFor(name: string) {
  const neon = name === 'PyPTO 研究组' || name === '代码与 PR 审查组'
  return {
    agent: neon ? ('antigravity' as const) : ('codex' as const),
    model: neon ? 'gemini-4-neon' : 'gpt-6.3-astra'
  }
}
export function InstallLeads({ h }: { h: Directory }) {
  const [message, set] = useState('')
  const [busy, wait] = useState(false)
  const lock = useRef(false)
  const units = h.library?.units ?? []
  if (units.length !== roster.size || !units.every((x) => roster.has(x.name))) {
    return null
  }
  const distinct = new Set(units.map((u) => u.leader)).size === units.length
  async function install() {
    if (lock.current) {
      return
    }
    lock.current = true
    wait(true)
    try {
      const caps = await callBotRpc<{ teamCouncil?: boolean }>(h, 'bots.groups.list', {})
      if (!caps.teamCouncil) {
        throw new Error('请先更新主机')
      }
      let lib = await callBotRpc<Library>(h, 'bots.project.resources', { action: 'units' })
      if (lib.version !== h.library?.version) {
        throw new Error('名录已更新，请刷新')
      }
      const roots = (await callBotRpc<{ bots: Bot[] }>(h, 'bots.list', {})).bots.filter(
        (x) => !x.teamRepoId && !x.projectId && !x.shareViewer
      )
      for (const u of units) {
        const name = roster.get(u.name)!
        const { agent, model } = modelFor(u.name)
        const found = roots.filter((b) => b.name === name)
        if (
          found.length > 1 ||
          found.some((x) => x.agent !== agent || x.launch?.model !== model || x.paused)
        ) {
          throw new Error(`请先核对同名成员 ${name}`)
        }
        if (found[0]?.id === u.leader) {
          continue
        }
        if (roots.find((x) => x.id === u.leader)?.name !== '团队负责人') {
          throw new Error(`请手动确认现有负责人 ${u.name}`)
        }
        set(`正在配置 ${name}`)
        const duty =
          '独立评估本组适配度，参与联合会议，明确交付接口，向本组成员派工并验收。担任主负责人时协调上下游、退回不合格产物并统一汇报。'
        const lead =
          found[0] ??
          (await createBot(h.hostId, {
            name,
            agent,
            forGroup: true,
            permissionMode: 'ask',
            launch: { model },
            seed: {
              purpose: `${u.name}，专长为${u.area}`,
              does: `${duty}按当前项目的授权和团队技能执行，不直接改代码或代替用户批准。`,
              watches: '依赖、时间、成本、验收证据和跨组写入冲突。',
              reports: '使用中文。向上游交付可核查结果，明确未验证项。未经确认不得跨项目传播记忆。'
            }
          }))
        const operation = {
          ...u,
          leader: lead.id,
          positions: [
            { botId: lead.id, role: '团队负责人', duty, executor: false },
            ...u.positions.filter((p) => p.botId !== u.leader)
          ]
        }
        lib = await callBotRpc<Library>(h, 'bots.project.resources', {
          action: 'units',
          change: { version: lib.version, operation }
        })
      }
      set('')
    } catch (e) {
      set(botErrorText(e))
    } finally {
      await refreshBotHost(h.hostId).catch(() => undefined)
      notifyDirectory()
      wait(false)
      lock.current = false
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
      {distinct ? (
        <span data-leads-installed>已配置 7 位独立负责人 · 从项目需求大厅发起协作</span>
      ) : (
        <Button
          data-install-leads
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void install()}
        >
          配置七组独立负责人
        </Button>
      )}
      <span data-lead-message>{message}</span>
    </div>
  )
}
