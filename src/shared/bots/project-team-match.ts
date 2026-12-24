import { seatFor, type ProjectTeam } from './project-team'

const specialties = [
  [/知识|提炼|沉淀|知识库|distill|knowledge/iu, /知微|athena|知识|knowledge/iu],
  [/调研|资料|研究|research/iu, /求索|sophia|调研|研究|research/iu],
  [/测试|回归|复测|验证|ttk|test/iu, /试金|tesla|测试|回归|test/iu],
  [/方案评审|架构评审/iu, /方案评审员|明策|prometheus/iu],
  [/审查|审计|评审|review/iu, /代码审查员|明鉴|sentinel|审查|评审|review/iu],
  [
    /设计|架构|规划|方案|architect/iu,
    /方案评审员|经纬|明策|atlas|prometheus|技术负责人|架构|architect/iu
  ],
  [/修复|开发|实现|编码|fix|implement/iu, /攻坚|疾风|forge|开发|developer/iu]
] as const

/** Only already eligible members of this project. No new bot or permission is granted. */
export function matchTeamMember<T extends { id: string; name: string; paused?: boolean }>(
  team: ProjectTeam | undefined,
  bots: readonly T[],
  title: string,
  detail: string
): T | undefined {
  if (!team || team.mode !== 'execution' || !title.trim()) {
    return undefined
  }
  const specialty =
    specialties.find(([task]) => task.test(title)) ??
    specialties.find(([task]) => task.test(detail))
  const work = specialty === specialties.at(-1)
  const candidates = bots.flatMap((bot) => {
    const seat = seatFor(team, bot.id)
    if (bot.paused || seat.access === 'discussion' || (work && seat.access !== 'work')) {
      return []
    }
    const load =
      team.tasks?.filter(
        (t) => t.botId === bot.id && ['running', 'draft', 'waiting'].includes(t.status)
      ).length ?? 0
    return [{ bot, match: specialty?.[1].test(`${bot.name} ${seat.role}`) ? 1 : 0, load }]
  })
  return candidates.sort((a, b) => b.match - a.match || a.load - b.load)[0]?.bot
}
