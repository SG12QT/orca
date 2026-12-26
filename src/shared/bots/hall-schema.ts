import * as z from 'zod'
const n = z.number().int().positive()
const zero = z.number().int().nonnegative()
const text = z.string().trim().min(1)
const report = text
export const request = z.object({ version: zero, text: text.max(2400) })
export const bid = z.object({ score: zero.max(100), message: report })
export const meeting = z.object({
  message: report,
  orders: z
    .array(z.object({ team: n, goal: text.max(320), after: z.array(n).max(6) }))
    .min(1)
    .max(7)
})
export const plan = z.object({
  message: report,
  jobs: z
    .array(
      z.object({
        member: n,
        title: text.max(160),
        detail: text.max(900),
        write: z.boolean(),
        scope: text.max(240),
        after: z.array(n).max(2)
      })
    )
    .min(1)
    .max(3)
})
export const reportBack = z.object({ message: report, redo: zero })
export const hallStep = z.object({
  unitId: text,
  kind: z.enum(['bid', 'conference', 'plan', 'ratify', 'job', 'handoff', 'final']),
  write: z.boolean().optional(),
  scope: text.optional(),
  score: zero.optional(),
  long: z.boolean().optional(),
  omitted: z.boolean().optional(),
  tokens: zero.optional(),
  started: zero.optional(),
  ended: zero.optional(),
  jobs: plan.shape.jobs.optional()
})
const squad = z.object({
  id: text,
  name: text,
  area: text,
  lead: text,
  staff: z.array(z.object({ botId: text, role: text, executor: z.boolean() })),
  load: zero,
  accepted: zero,
  firstPass: zero,
  ms: zero,
  tokens: zero.optional()
})
export type Squad = z.infer<typeof squad>
export const Hall = z.object({
  id: text,
  text: text.max(2400),
  created: n,
  closed: n.optional(),
  phase: z.enum([
    'bidding',
    'meeting',
    'planning',
    'approval',
    'working',
    'delivered',
    'closed',
    'cancelled'
  ]),
  teams: z.array(squad).min(1).max(12),
  primary: text.optional(),
  orders: meeting.shape.orders.optional(),
  paused: z.boolean().optional(),
  authorized: z.boolean().optional(),
  events: z.array(
    z.object({
      at: n,
      text: text.max(3000),
      who: text,
      task: n.optional(),
      messageId: z.string().uuid().optional()
    })
  )
})
export type Hall = z.infer<typeof Hall>
export const hallCommand = z.discriminatedUnion('op', [
  z.object({ op: z.literal('start'), writes: z.boolean(), review: z.boolean() }),
  z.object({ op: z.literal('pass'), task: n }),
  z.object({ op: z.literal('redo'), task: n, reason: text.max(900) }),
  z.object({ op: z.literal('revise'), reason: text.max(900) }),
  z.object({ op: z.literal('recover'), task: n }),
  z.object({ op: z.literal('retry'), task: n }),
  z.object({ op: z.literal('pause') }),
  z.object({ op: z.literal('resume') }),
  z.object({ op: z.literal('cancel') }),
  z.object({ op: z.literal('accept') })
])
export type HallCommand = z.infer<typeof hallCommand>
