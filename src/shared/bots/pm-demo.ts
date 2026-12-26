import { createNonSecureContextUuid as uuid } from '../identifiers/non-secure-context-uuid'
import { transitionPm, type Run } from './pm-engine'
import { plan, type Plan } from './pm-schema'
import { readyTask, taskVerdict } from './project-team-tasks'
export function demoPlan(text: string): Plan {
  const steps: Plan['steps'] = []
  type Step = Plan['steps'][number]
  const area: Step['area'] = /pypto/iu.test(text)
    ? 'PyPTO'
    : /故障|修复/u.test(text)
      ? '故障诊断'
      : /性能/u.test(text)
        ? '性能优化'
        : /知识/u.test(text)
          ? '知识沉淀'
          : /agent/iu.test(text)
            ? 'AI 工程'
            : 'AscendC'
  const complex = /跨组|复杂|并行|返工/u.test(text)
  const write = /实现|开发|修复|优化/u.test(text) && !/只读/u.test(text)
  function add(
    a: Step['area'],
    role: Step['role'],
    objective: string,
    after: number[] = [],
    w = false
  ) {
    return steps.push({ area: a, role, objective, after, write: w })
  }
  if (complex) {
    add(area, '临时负责人', '拆解需求，明确边界和验收条件')
    add(area, '研究', '核对技术约束', [1])
    add('性能优化', '复杂开发', '分析数据路径和性能瓶颈', [1])
    add(area, '复杂开发', '整合研究结果，完成方案或实现', [2, 3], write)
    add('测试验证', '验证', '验证常规和边界输入', [4])
    add('独立审查', '审查', '独立复核证据，必要时退回开发', [4, 5])
    add('知识沉淀', '知识整理', '整理本项目可复用经验，不自动发布', [6])
    add(area, '临时负责人', '汇总验收结论和剩余风险', [7])
  } else if (write) {
    add(area, '常规开发', '按需求完成最小改动', [], true)
    add('测试验证', '验证', '验证改动与边界情况', [1])
  } else {
    add(area, area === '知识沉淀' ? '知识整理' : '研究', '只读核对并给出结论')
  }
  return plan.parse({
    id: uuid(),
    text,
    answer: complex
      ? '跨领域需求，增加临时负责人。并行分析后合并，由独立审查把关。'
      : write
        ? '范围明确，由开发和验证依次完成。'
        : '只需一名成员进行只读分析。',
    steps
  })
}
export function demoNext(s: Run): Run {
  const waiting = readyTask(s.tasks, s.parallelism)
  if (waiting) {
    return transitionPm(s, { ...waiting, status: 'running', messageId: uuid() })
  }
  const t = s.tasks.find((x) => x.status === 'running')
  if (!t) {
    return s
  }
  const redo = s.pm.plan.steps[t.pmIndex!].role === '审查' && t.round === 1 && !s.pm.review
  const reply = `${
    redo
      ? `PM_REDO ${t.dependsOn[0]} 请补充空输入验证`
      : `模拟完成 · ${t.detail}${t.replaces ? '，已补充空输入验证' : ''}`
  }\nTEAM_DONE`
  const verdict = taskVerdict({ reply, outcome: 'success' }, false)
  return transitionPm(s, {
    ...t,
    status: t.checkpoint ? 'verify' : verdict,
    result: reply,
    pmTokens: 120
  })
}
