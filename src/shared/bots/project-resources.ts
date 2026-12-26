import { pmRequest, pmPlan } from './pm-schema'
import { unitRequest } from './leader-schema'
import * as z from 'zod'
import { hubCommand } from './role-package'
import { capabilityCommand } from './project-capabilities'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

const resourceId = z
  .string()
  .min(1)
  .max(256)
  .regex(/^(skill|knowledge|workflow|resource|agent|prompt):[^\s]+$/)
const common = {
  id: resourceId,
  name: z.string().min(1).max(256),
  version: z.string().max(100),
  updated: z.string().max(100)
}
export const ResourceReference = z
  .object({ ...common, text: z.string().max(12000), truncated: z.boolean() })
  .strict()
export const ProjectReferences = z
  .array(ResourceReference)
  .max(16)
  .refine((rows) => new Set(rows.map((r) => r.id)).size === rows.length, 'Duplicate resource')
  .refine(
    (rows) => rows.reduce((n, r) => n + r.text.length, 0) <= 32000,
    'Project references exceed 32,000 characters'
  )
export const LibraryCatalog = z.object({
  schema: z.literal(1),
  items: z
    .array(
      z.object({
        ...common,
        kind: z.enum(['skill', 'knowledge', 'workflow', 'resource', 'agent', 'prompt']),
        category: z.string().max(160),
        tags: z.array(z.string().max(128)).max(64),
        description: z.string().max(1200),
        files: z.number().int().nonnegative()
      })
    )
    .max(10000)
})
export const ProjectResources = lazyZodSchema(() =>
  z.discriminatedUnion('action', [
    pmRequest,
    pmPlan,
    unitRequest,
    z
      .object({
        action: z.literal('delivery'),
        groupId: z.string().min(1),
        task: z.number().int().positive()
      })
      .strict(),
    z
      .object({
        action: z.literal('studioMember'),
        groupId: z.string().min(1).max(256),
        memberId: z.string().min(1).max(1024)
      })
      .strict(),
    z.object({ action: z.literal('pulse') }).strict(),
    z
      .object({ action: z.literal('usage'), before: z.number().int().positive().optional() })
      .strict(),
    z
      .object({
        action: z.literal('history'),
        groupId: z.string().min(1).max(256).optional(),
        before: z.number().int().positive().optional()
      })
      .strict(),
    z.object({ action: z.literal('hub'), command: hubCommand }).strict(),
    z
      .object({
        action: z.literal('capabilities'),
        workspaceId: z.string().min(1).max(32768),
        botId: z.string().min(1).max(256),
        command: capabilityCommand
      })
      .strict(),
    z.object({ action: z.literal('library') }).strict(),
    z
      .object({
        action: z.literal('publishKnowledge'),
        title: z.string().trim().min(1).max(200),
        content: z.string().trim().min(1).max(12000),
        source: z.string().trim().min(1).max(500),
        reviewed: z.literal(true)
      })
      .strict(),
    z
      .object({
        action: z.literal('skillPackage'),
        name: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/)
      })
      .strict(),
    z.object({ action: z.literal('preview'), id: resourceId }).strict(),
    z.object({ action: z.literal('read'), workspaceId: z.string().min(1).max(32768) }).strict(),
    z
      .object({
        action: z.literal('save'),
        workspaceId: z.string().min(1).max(32768),
        revision: z.number().int().nonnegative(),
        resources: ProjectReferences
      })
      .strict()
  ])
)
export type ResourceReference = z.infer<typeof ResourceReference>
export type LibraryItem = z.infer<typeof LibraryCatalog>['items'][number]
export type ProjectResources = z.infer<typeof ProjectResources>
export type ProjectBindings = { revision: number; resources: ResourceReference[] }
