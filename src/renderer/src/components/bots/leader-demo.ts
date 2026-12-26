import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import { commandTeam } from '../../../../shared/bots/leader-engine'
import { transitionTeam } from '../../../../shared/bots/leader-transition'
import { readyTask, taskVerdict } from '../../../../shared/bots/project-team-tasks'
import type { ProjectTeam, TeamTask } from '../../../../shared/bots/project-team'
import type { Proposal } from '../../../../shared/bots/leader-schema'

export const sampleText = '帮我排查 AscendC 算子 UT 注册失败，修复方案先给我审查，保留原计算逻辑。'
export const demoStaff = [
  '团队负责人',
  '技术研究员',
  '技术负责人',
  '开发工程师',
  '测试工程师',
  '代码审查员'
].map((name, i) => ({ name, id: `example-${i}` }))
export const uid = () => createNonSecureContextUuid()
export function sandboxTeam() {
  return commandTeam(
    { mode: 'discussion', seats: [] },
    {
      op: 'bind',
      unit: {
        name: 'AscendC 算子研发组',
        area: '算子设计、UT 注册和回归验证',
        leader: demoStaff[0].id,
        positions: demoStaff.map((p) => ({ role: p.name, botId: p.id }))
      },
      policy: 'select',
      workers: [demoStaff[3].id, demoStaff[4].id],
      parallelism: 3
    },
    uid
  )
}
function plan(request: string): Proposal {
  const only = /只讨论|先别执行/.test(request)
  return {
    reply: only
      ? '可以，先讨论注册链、编译条件和用例发现机制，不派工。'
      : '适配度高。研究员和测试工程师将并行排查注册链与复现条件，再由技术负责人给出方案。通过后交给开发工程师，测试和代码审查独立进行。演练只使用示例数据。',
    steps: only
      ? []
      : [
          {
            title: '梳理 UT 注册链',
            detail: '梳理目标架构、源文件收集与注册条件。',
            member: 2,
            after: [],
            review: false,
            topic: '根因定位'
          },
          {
            title: '复现缺失用例',
            detail: '记录预期和实际枚举的测试集差异。',
            member: 5,
            after: [],
            review: false,
            topic: '根因定位'
          },
          {
            title: '设计修复方案',
            detail: '基于两份证据制定最小修改方案。',
            member: 3,
            after: [1, 2],
            review: !/无需审查|不用确认/.test(request),
            topic: '技术方案'
          },
          {
            title: '修复注册配置',
            detail: '仅调整 UT 构建条件，不改变算子逻辑。',
            member: 4,
            after: [3],
            review: false,
            topic: '开发与验证'
          },
          {
            title: '回归验证',
            detail: '对照修复前后的用例枚举结果。',
            member: 5,
            after: [4],
            review: false,
            topic: '开发与验证'
          },
          {
            title: '独立代码审查',
            detail: '确认其他架构及计算路径不受影响。',
            member: 6,
            after: [4],
            review: false,
            topic: '开发与验证'
          }
        ]
  }
}
function answer(t: TeamTask, team: ProjectTeam) {
  const partners = team.tasks?.find(
    (x) => x.workflowRunId === t.workflowRunId && x.directive?.kind === 'brief'
  )?.directive?.partners
  if (partners?.length) {
    if (t.directive?.kind === 'brief') {
      const worker = team.seats.findIndex(
        (s) => s.botId !== team.office?.leader && s.access !== 'discussion'
      )
      return JSON.stringify({
        reply: `建议由主组先分析，再邀请${partners
          .map((p) => p.name)
          .join('、')}分别复核，最后由我汇总。`,
        steps: [
          {
            title: '主组分析',
            member: worker + 1,
            detail: '明确目标、现状与验收标准，整理待复核项。',
            topic: '方案',
            review: false,
            after: []
          },
          ...partners.map((p, i) => ({
            title: `${p.name}复核`,
            member: team.seats.length + i + 1,
            after: [1],
            detail: p.area,
            review: false,
            topic: '专业复核'
          }))
        ]
      })
    }
    if (t.directive?.kind === 'report') {
      return `协作预演完成，已汇总${partners.map((p) => p.name).join('、')}的模拟意见。没有实际执行或验证项目。`
    }
    if (t.directive?.partner) {
      return `模拟回传 · ${t.directive.partner.name} 已复核主组方案，并列出需要真实验证的条件。`
    }
    return '模拟主组分析完成，已提交协作复核。'
  }
  if (t.directive?.kind === 'brief') {
    return JSON.stringify(plan(t.directive.ownerText ?? ''))
  }
  if (t.directive?.kind === 'note') {
    return '收到补充要求，已暂停后续派工。请检查待执行的步骤后恢复。'
  }
  const body: Record<string, string> = {
    '梳理 UT 注册链': '示例发现：目标架构的测试源文件未加入 UT 构建列表，注册宏没有机会执行。',
    复现缺失用例: '示例对照：基线期望 12 项，目标环境枚举到 11 项，缺少边界用例。',
    设计修复方案:
      '修复范围：仅限 UT 构建配置。\n1. 对目标架构补齐测试源文件。\n2. 对照枚举清单，验证缺失用例恢复。\n3. 保持算子计算逻辑不变。',
    修复注册配置: '示例补丁：将缺失用例加入目标架构测试源列表，未实际写入文件。',
    回归验证: '模拟结果：12 项用例均可发现。实际编译和上板仍待验证。',
    独立代码审查: '示例变更只涉及测试源列表，不涉及内核实现。',
    负责人汇总:
      '演练完成。已模拟注册排查、方案审查、修订、实现和并行复核。没有运行真实编译、测试或修改项目。'
  }
  return (
    (body[t.title] ?? t.title) +
    (t.feedback
      ? `\n修订说明：${t.feedback}\n追加检查：对其他架构执行负向对照，出现差异时撤销此次变更。`
      : '')
  )
}
// The demo has no transport, account, project path, or dispatch capability.
export function advanceDemo(team: ProjectTeam) {
  let s = team
  for (const t of team.tasks ?? []) {
    if (t.status !== 'running') {
      continue
    }
    const result = answer(t, team),
      raw = `${result}\nTEAM_DONE`
    const verdict = taskVerdict({ reply: raw, outcome: 'success' }, false)
    s = transitionTeam(
      s,
      { ...t, status: t.checkpoint && verdict === 'done' ? 'verify' : verdict, result },
      raw,
      uid
    )
  }
  for (let i = 0; i < 4; i++) {
    const next = readyTask(s.tasks ?? [], s.parallelism)
    if (!next) {
      break
    }
    s = transitionTeam(s, { ...next, status: 'running' }, undefined, uid)
  }
  return s
}
