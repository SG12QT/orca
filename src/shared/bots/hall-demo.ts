import { createHall, type State } from './hall-state'
import { transitionHall } from './hall-engine'
import { readyTask } from './project-team-tasks'
import type { TeamTask } from './project-team'
const examples = [
  ['AscendC 算子研发组', '算子开发与实现', '高级开发工程师', /ascendc|开发|实现/iu],
  ['算子问题定位与修复组', '定位与修复', '复杂问题修复', /修复|缺陷|失败|异常/iu],
  ['算子测试与兼容性组', '兼容性与回归', '测试执行', /兼容|回归|测试/iu],
  ['算子性能优化组', '基线与瓶颈', '优化实现', /性能|优化|吞吐/iu],
  ['代码与 PR 审查组', '变更审查', '主审工程师', /审查|审阅|\bpr\b/iu],
  ['知识与 Skill 研究组', '知识提炼', '知识整理负责人', /知识|skill/iu],
  ['PyPTO 研究组', '编程与编译研究', '原型开发', /pypto/iu]
] as const
export function demoHall(text: string) {
  return createHall(
    text,
    examples.map(([name, area, role], i) => ({
      id: String(i),
      name,
      area,
      lead: `lead-${i}`,
      staff: [{ botId: `worker-${i}`, role, executor: i !== 4 && i !== 5 }],
      load: 0,
      accepted: 0,
      firstPass: 0,
      ms: 0
    }))
  )
}
function reply(s: State, t: TeamTask) {
  const h = s.hall,
    u = h.teams.find((x) => x.id === t.hallStep!.unitId)!
  const i = Number(u.id)
  switch (t.hallStep!.kind) {
    case 'bid': {
      const at = h.text.search(examples[i][3])
      return {
        score: at < 0 ? (i === 0 ? 72 : 42) : 99 - Math.min(at, 22),
        message: `${(at < 0 ? '可协助' : '匹配需求，建议负责') + u.area}。当前无排队任务。`
      }
    }
    case 'conference': {
      const ids = [...new Set([Number(h.primary), 0, 2, 3])].slice(0, 3)
      return {
        message: '各组先约定输入和验收范围，协作组独立执行并回交，最后由我统一复核。',
        orders: ids.map((n, index) => ({
          team: n + 1,
          goal: `${h.teams[n].area}，提交可核查的证据`,
          after: index === 0 ? [] : [ids[0] + 1]
        }))
      }
    }
    case 'plan':
      return {
        message: `由${u.staff[0].role}负责，核实上游边界后交付。`,
        jobs: [
          {
            member: 1,
            title: u.area,
            detail: t.detail,
            scope: `模拟产物 / ${u.name}`,
            write:
              u.staff[0].executor &&
              !s.tasks.some((x) => x.superseded && x.hallStep?.kind === 'conference'),
            after: []
          }
        ]
      }
    case 'ratify':
      return { message: '已核对各组交付接口、分工与授权范围，请确认联合计划。', redo: 0 }
    case 'job':
      return `模拟交付 · ${u.area}${t.round ? '，已补充边界用例及对照结果。' : '，首版报告已提交。'}`
    case 'handoff':
      return { message: `${u.name}已复核并移交本组模拟报告。`, redo: 0 }
    default: {
      const redo = s.tasks.find(
        (x) => x.hallStep?.kind === 'job' && x.hallStep.unitId !== h.primary
      )
      return redo && !redo.superseded
        ? { message: '请协作组补充边界用例和对照结果。', redo: redo.id }
        : {
            message: '已完成三组模拟交接与复核，返工报告已补齐。未运行模型、命令或真实验证。',
            redo: 0
          }
    }
  }
}
export function demoNext(s: State) {
  const running = s.tasks.find((t) => t.status === 'running')
  if (!running) {
    const t = readyTask(s.tasks, s.parallelism)
    return t ? transitionHall(s, { ...t, status: 'running' }) : s
  }
  const output = reply(s, running)
  const raw = `${typeof output === 'string' ? output : JSON.stringify(output)}\nTEAM_DONE`
  return transitionHall(
    s,
    { ...running, status: running.checkpoint ? 'verify' : 'done', result: raw },
    raw
  )
}
