import type { Unit, Library, Partner, Order } from './leader-schema'
import type { ProjectTeam, TeamTask } from './project-team'

// Intent vocabulary supplements the host's own names, specialties and roles.
// Count a concept once, irrespective of repetitions in the request.
const domains: [string, RegExp, RegExp, string[]][] = [
  ['PyPTO', /pypto|pypto研究/i, /编译路径|编程模型/, ['pypto', 'pypto-ir', 'pto ir', '编程模型']],
  [
    '性能',
    /性能|调优/,
    /基准|瓶颈/,
    [
      '性能',
      '提速',
      '调优',
      '耗时',
      '延迟',
      '瓶颈',
      '吞吐',
      'profiling',
      'trace',
      '带宽',
      'benchmark',
      '优化'
    ]
  ],
  [
    '测试',
    /测试|兼容|验证组/,
    /回归|测试/,
    [
      '验证',
      '回归',
      '测例',
      '测试',
      '兼容',
      '上板',
      '精度对比',
      '边界用例',
      '覆盖率',
      'ut',
      '单测',
      '跨芯片',
      '仿真'
    ]
  ],
  [
    '故障',
    /故障|修复|定位/,
    /修复|异常/,
    [
      '报错',
      '故障',
      '排查',
      '修复',
      '失败',
      '崩溃',
      '精度异常',
      '内存越界',
      '根因',
      'bug',
      '不一致'
    ]
  ],
  ['审查', /审查|评审/, /合入/, ['审查', '评审', 'review', '合入', '审阅', '检视', 'pr']],
  [
    '知识',
    /知识|skill/i,
    /提炼|知识/,
    ['提炼', '沉淀', '知识', 'skill', '整理经验', '最佳实践', '工作流', 'workflow', '归档']
  ],
  [
    '研发',
    /ascendc|研发组/i,
    /内核|kernel/i,
    [
      'ascendc',
      'simt',
      '新算子',
      '开发算子',
      '算子开发',
      '实现算子',
      '算子实现',
      'aclnn',
      'tiling',
      'kernel'
    ]
  ]
]
function terms(text: string) {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/(?:不用|不要|无需|不需要|不做|不必|跳过|排除|暂不)[^，。；、,;\n]{0,20}/gu, ' ')
}
export function recommendTeams(text: string, units: readonly Unit[]) {
  const q = terms(text)
  const words = new Set(q.match(/[a-z\d][a-z\d_+-]*/g) ?? [])
  const hit = (w: string) => (/^[a-z]+$/.test(w) ? words.has(w) : q.includes(w))
  return units
    .flatMap((unit) => {
      const name = unit.name.toLowerCase()
      const stem = name.replace(/(?:研究|研发|开发|小)?组$/u, '')
      const literal = q.includes(name) || (stem.length >= 2 && q.includes(stem))
      const reasons = new Set<string>()
      let score = 0
      if (literal) {
        score += 10
        reasons.add(stem || name)
      }
      for (const [domain, primary, secondary, keys] of domains) {
        const matches = keys.filter(hit)
        if (!matches.length) {
          continue
        }
        if (primary.test(unit.name)) {
          score +=
            (domain === 'PyPTO' ? 9 : domain === '研发' ? 5 : 6) + Math.min(3, matches.length - 1)
          if (matches.length === 1 && ['pr', '优化'].includes(matches[0])) {
            score -= 2
          }
          reasons.add(matches[0])
        } else if (secondary.test(unit.area) && !domains.some(([, rx]) => rx.test(unit.name))) {
          score += 2
          reasons.add(matches[0])
        }
      }
      const custom = [
        unit.name,
        unit.area,
        ...unit.positions.map((s) => s.role),
        ...(unit.skills ?? []).map((s) => s.name)
      ]
        .join(' ')
        .toLowerCase()
      const specific = (custom.match(/[a-z][a-z0-9_+-]{2,}|[\u4e00-\u9fff]{2,}/g) ?? []).find(
        (w) =>
          hit(w) &&
          ![
            '算子',
            '代码',
            '分析',
            '方案',
            '问题',
            '实现',
            '需要',
            '项目',
            '研究',
            '测试',
            '验证',
            '开发',
            '性能',
            '修复',
            '负责人',
            '优化',
            '支持',
            '工作',
            '兼容性',
            '技术负责人'
          ].includes(w) &&
          !domains.some(([, , , keys]) => keys.includes(w))
      )
      if (specific) {
        score += 3
        reasons.add(specific)
      }
      if (!score) {
        return []
      }
      return [{ unit, score, reasons: [...reasons] }]
    })
    .sort((a, b) => b.score - a.score || a.unit.name.localeCompare(b.unit.name, 'zh-CN'))
}

type Member = { id: string; teamParentId?: string; teamRepoId?: string; paused?: boolean }
export type Request = NonNullable<Extract<Order, { op: 'say' }>['invite']>
export function candidates(unit: Unit, team: ProjectTeam, bots: readonly Member[], repo: string) {
  // Prefer a specialist over the manager. No membership or permissions are added.
  return unit.positions.flatMap((p) => {
    if (p.botId === unit.leader) {
      return []
    }
    const bot = bots.find(
      (b) =>
        b.teamParentId === p.botId &&
        b.teamRepoId === repo &&
        !b.paused &&
        b.id !== team.office?.leader &&
        team.seats.some((s) => s.botId === b.id && s.access !== 'discussion')
    )
    return bot ? [{ botId: bot.id, role: p.role, parentId: p.botId }] : []
  })
}
export function resolvePartners(
  team: ProjectTeam,
  lib: Library,
  req: Request,
  bots: readonly Member[],
  repo: string
): Partner[] {
  const main = team.office?.unitId
  if (!main || !lib.units.some((u) => u.id === main) || req.version !== lib.version) {
    throw new Error('团队名录已更新或主组失效，请刷新后重试')
  }
  if (req.ids.length > 2 || new Set(req.ids).size !== req.ids.length) {
    throw new Error('最多邀请两个不同的协作组')
  }
  const used = new Set<string>()
  return req.ids.map((unitId) => {
    const u = lib.units.find((v) => v.id === unitId)
    if (!u || unitId === main) {
      throw new Error('协作组无效')
    }
    const list = candidates(u, team, bots, repo)
    const chosen = list.find((p) => !used.has(p.botId)) ?? list[0]
    if (!chosen) {
      throw new Error(`${u.name} 没有已获当前项目授权的可用专业成员`)
    }
    used.add(chosen.botId)
    return { unitId, name: u.name, area: u.area, ...chosen }
  })
}

export function taskRole(t: TeamTask, role: string) {
  const partner = t.directive?.partner
  return partner ? `${partner.name} · ${partner.role}` : role
}
export function supportsUnit(t: TeamTask, unitId?: string) {
  return (
    !!unitId &&
    (t.hallStep?.unitId ?? t.directive?.partner?.unitId) === unitId &&
    !t.superseded &&
    t.status !== 'cancelled'
  )
}
