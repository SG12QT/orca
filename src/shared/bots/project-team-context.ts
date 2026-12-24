import { ProjectReferences } from './project-resources'
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export const TeamContextTarget = lazyZodSchema(() =>
  z.object({ botId: z.string().min(1).optional() }).strict()
)
export const TeamContext = lazyZodSchema(() =>
  z
    .object({
      revision: z.number().int().nonnegative(),
      resources: ProjectReferences.optional(),
      memory: z.string().max(6000),
      skills: z.array(z.string().min(1).max(512)).max(32)
    })
    .strict()
)
export const TeamContextUpdate = lazyZodSchema(() =>
  TeamContextTarget.extend({ value: TeamContext })
)
export type TeamContext = z.infer<typeof TeamContext>
export type TeamContextTarget = z.infer<typeof TeamContextTarget>
export type ProjectContextView = {
  value: TeamContext
  available: string[]
  inherited?: { duties: string; skills: string[] }
}
