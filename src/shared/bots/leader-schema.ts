import * as z from 'zod'
const short = z.string().trim().min(1).max(80)
const role = z.string().trim().min(1).max(48)
const id = z.string().min(1).max(256)
const number = z.number().int().positive()
export const Unit = z
  .object({
    id: z.string().uuid().optional(),
    name: short,
    memory: z.string().max(4500).optional(),
    skills: z
      .array(z.object({ name: short, text: z.string().trim().min(1).max(3000) }))
      .max(8)
      .optional(),
    policy: z.enum(['all', 'select', 'none']).optional(),
    parallelism: z.number().int().min(1).max(4).optional(),
    area: z.string().trim().min(1).max(200),
    leader: id,
    positions: z
      .array(
        z.object({
          botId: id,
          role,
          duty: z.string().max(1000).optional(),
          memory: z.string().max(1500).optional(),
          executor: z.boolean().optional()
        })
      )
      .min(2)
      .max(32)
  })
  .refine(
    (u) =>
      new Set(u.positions.map((s) => s.botId)).size === u.positions.length &&
      u.positions.some((s) => s.botId === u.leader),
    '负责人必须在团队中，岗位不能重复绑定成员'
  )
export type Unit = z.infer<typeof Unit>
export const Library = z.object({
  version: z.number().int().nonnegative(),
  units: z.array(Unit).max(48)
})
export type Library = z.infer<typeof Library>
export const unitRequest = z
  .object({
    action: z.literal('units'),
    change: z
      .object({
        version: z.number().int().nonnegative(),
        operation: z.union([Unit, z.object({ remove: short })])
      })
      .optional()
  })
  .strict()
const policy = z.enum(['select', 'all', 'none'])
export const Office = z.object({
  unitId: z.string().uuid().optional(),
  name: short,
  area: z.string().trim().min(1).max(200),
  leader: id,
  policy,
  paused: z.boolean().optional(),
  active: z.string().uuid().optional(),
  events: z.array(
    z.object({
      at: number,
      run: z.string().uuid(),
      who: z.string(),
      text: z.string(),
      task: number.optional(),
      kind: z.enum(['owner', 'reply', 'route', 'review', 'system'])
    })
  )
})
export type Office = z.infer<typeof Office>
const partner = z.object({
  unitId: z.string().uuid(),
  name: short,
  area: z.string().max(200),
  botId: id,
  role,
  parentId: id
})
export type Partner = z.infer<typeof partner>
export const directive = z.object({
  kind: z.enum(['brief', 'step', 'report', 'note']),
  topic: z.string().max(80),
  version: number,
  ownerText: z.string().optional(),
  partners: z.array(partner).max(2).optional(),
  partner: partner.optional()
})
export const order = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('bind'),
    unit: Unit,
    policy,
    workers: z.array(id).max(32),
    parallelism: z.number().int().min(1).max(4)
  }),
  z.object({
    op: z.literal('say'),
    invite: z
      .object({
        version: z.number().int().nonnegative(),
        ids: z.array(z.string().uuid()).min(1).max(2)
      })
      .optional(),
    text: z.string().trim().min(1).max(2400),
    threadId: id.optional()
  }),
  z.object({ op: z.literal('gate'), task: number, enabled: z.boolean() }),
  z.object({ op: z.literal('control'), command: z.enum(['pause', 'resume', 'start', 'cancel']) }),
  z.object({
    op: z.literal('review'),
    task: number,
    version: number,
    decision: z.enum(['approve', 'redo']),
    reason: z.string().trim().max(900)
  })
])
export type Order = z.infer<typeof order>
export const proposal = z.object({
  reply: z.string().trim().min(1).max(1500),
  steps: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(120),
        member: number,
        detail: z.string().trim().min(1).max(900),
        after: z.array(number).max(10),
        review: z.boolean(),
        topic: short
      })
    )
    .max(10)
})
export type Proposal = z.infer<typeof proposal>
