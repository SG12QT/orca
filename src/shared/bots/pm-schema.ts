import * as z from 'zod'
export const areas = [
  'AscendC',
  'PyPTO',
  '性能优化',
  'AI 工程',
  '故障诊断',
  '测试验证',
  '独立审查',
  '知识沉淀'
] as const
export const roles = [
  '临时负责人',
  '研究',
  '复杂开发',
  '常规开发',
  '验证',
  '审查',
  '知识整理'
] as const
const codex = { agent: 'codex', model: 'gpt-6.3-astra' } as const
const agy = { agent: 'antigravity', model: 'gemini-4-neon' } as const
const open = { agent: 'opencode', model: 'cannbot/DeepSeek-V4.1-Flash' } as const
export const profiles = {
  临时负责人: { ...codex, parent: '技术负责人' },
  研究: { ...agy, parent: '技术研究员' },
  复杂开发: { ...codex, parent: '高级开发工程师' },
  常规开发: { ...open, parent: '开发工程师' },
  验证: { ...open, parent: '测试工程师' },
  审查: { ...agy, parent: '代码审查员' },
  知识整理: { ...codex, parent: '知识整理员' }
}
const id = z.string().uuid()
const text = z.string().trim().min(1).max(2400)
const version = z.number().int().nonnegative()
const number = z.number().int().positive()
const step = z.object({
  area: z.enum(areas),
  role: z.enum(roles),
  objective: z.string().trim().min(1).max(600),
  write: z.boolean(),
  after: z.array(number).max(7)
})
export const proposal = z
  .object({ answer: text, steps: z.array(step).max(8) })
  .superRefine(({ steps }, ctx) => {
    steps.forEach((x, i) => {
      if (
        x.after.some((n) => n > i) ||
        new Set(x.after).size !== x.after.length ||
        (x.write && !['复杂开发', '常规开发', '验证'].includes(x.role))
      ) {
        ctx.addIssue({
          code: 'custom',
          message: '依赖必须引用前序步骤，写权限仅适用于开发和验证',
          path: ['steps', i]
        })
      }
    })
  })
export const plan = proposal.safeExtend({ id, text })
export type Plan = z.infer<typeof plan>
const limits = { calls: number.max(64), tokenLimit: version.max(10000000), parallel: number.max(4) }
export const notebook = z.object({
  version,
  goal: z.string().max(1200),
  notes: z.string().max(3000),
  enabled: z.array(z.enum(areas)).min(1).max(8),
  ...limits,
  history: z.array(z.object({ user: text, answer: text, at: version })).max(40),
  draft: plan.optional()
})
export type Notebook = z.infer<typeof notebook>
export function blankBook(): Notebook {
  return {
    version: 0,
    goal: '',
    notes: '',
    enabled: [...areas],
    calls: 16,
    tokenLimit: 100000,
    parallel: 3,
    history: []
  }
}
export const pmRequest = z.object({
  action: z.literal('pm'),
  workspaceId: z.string().min(1).optional(),
  change: notebook.optional()
})
export const pmPlan = z.object({
  action: z.literal('pmPlan'),
  text,
  project: z.string().max(1000).optional(),
  context: z.string().max(6000),
  book: notebook
})
export const approval = z.object({ planId: id, version, writes: z.boolean(), review: z.boolean() })
export type Approval = z.infer<typeof approval>
export const pmCommand = z.object({
  op: z.enum(['pause', 'resume', 'stop', 'pass', 'retry', 'redo', 'extend', 'accept']),
  task: number.optional(),
  reason: z.string().trim().max(1000).optional()
})
export type Command = z.infer<typeof pmCommand>
export const pmRun = z.object({
  phase: z.enum(['working', 'delivered', 'closed', 'cancelled']),
  plan,
  ...limits,
  used: version,
  spent: version,
  unknown: version,
  paused: z.boolean(),
  review: z.boolean(),
  writes: z.boolean(),
  events: z.array(z.object({ at: version, note: z.string().max(1400) })).max(500)
})
