import type { Partner } from './leader-schema'
import type { State } from './leader-engine'
import type { ProjectTeam, TeamTask } from './project-team'
export function runTasks(team: ProjectTeam, run = team.office?.active) {
  return (team.tasks ?? []).filter(
    (t) => t.directive && run && t.workflowRunId === run && !t.superseded
  )
}
function planner(s: State, partners: Partner[] = []) {
  return [
    '你是团队负责人。用中文直接和用户沟通。此次仅规划，不执行。结合专长、当前项目和成员权限评估适配、风险和分工。尊重用户要求的审查节点。不要把计划当作授权。讨论或需要追问时 steps 为空。',
    '仅返回一行 JSON，接着另起一行写 TEAM_DONE。reply 是对用户的自然语言回复，最多 500 字。steps 最多 10 项。member 为下方岗位编号，after 为前置步骤序号（从 1 开始），无依赖可并行。review 表示此产物需用户确认，topic 为讨论主题。无需增加最终汇总步骤。',
    '{"reply":"…","steps":[{"title":"…","member":2,"after":[],"detail":"…","review":false,"topic":"…"}]}',
    JSON.stringify({
      team: s.office.name,
      area: s.office.area,
      collaboration: partners.length
        ? '协作组在岗位表末尾，使用对应的 member 编号安排专业咨询。每个受邀组至少一步，只审阅与建议，不允许编辑。按实际依赖安排，验证需要依赖被验证的产物。若仅讨论请保持 steps 为空。'
        : undefined,
      positions: [
        ...s.seats.map((a, i) => [
          i + 1,
          a.role,
          a.access,
          a.botId === s.office.leader ? 'Leader' : ''
        ]),
        ...partners.map((p, i) => [s.seats.length + i + 1, p.name, p.role, 'review', p.area])
      ]
    })
  ].join('\n')
}
export function leadPrompt(team: ProjectTeam, task: TeamTask) {
  if (!task.directive || !team.office) {
    return ''
  }
  const state = team as State
  const { kind, ownerText } = task.directive
  const updates = runTasks(team, task.workflowRunId)
    .filter((t) => t.directive?.kind === 'note' && t.status === 'done')
    .map((t) => t.directive?.ownerText)
  return [
    kind === 'brief' ? planner(state, task.directive.partners) : '',
    task.directive.partner
      ? `本步骤由协作组提供专业意见，仅审阅，不修改文件，不运行写操作，不另行派发。请交回结论、证据与未验证项。岗位信息 ${JSON.stringify(
          [task.directive.partner.name, task.directive.partner.role]
        )}`
      : '',
    kind === 'report' && runTasks(team, task.workflowRunId).some((t) => t.directive?.partner)
      ? '请按协作组注明结论来源，指出分歧、证据和未验证项，统一向用户汇报。'
      : '',
    ownerText ? `用户消息：${ownerText}` : '',
    kind === 'step' || kind === 'report'
      ? `已确认需求：${JSON.stringify(runTasks(team, task.workflowRunId)[0]?.directive?.ownerText)}`
      : '',
    updates.length ? `补充说明（不得扩大已批准的范围）：${JSON.stringify(updates)}` : '',
    kind === 'note'
      ? `当前进度：${JSON.stringify(runTasks(team).map((t) => [t.title, t.status]))}`
      : ''
  ]
    .filter(Boolean)
    .join('\n')
}
