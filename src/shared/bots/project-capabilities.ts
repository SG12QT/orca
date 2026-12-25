import { z } from 'zod'

export const capabilityBody = z
  .object({
    kind: z.enum(['knowledge', 'skill', 'workflow', 'duty', 'counterexample']),
    title: z.string().trim().min(1).max(120),
    content: z.string().trim().min(1).max(6000),
    source: z.string().trim().min(1).max(400)
  })
  .strict()
const revision = z.number().int().nonnegative()
const key = z.string().min(1).max(256)
const approval = { reviewed: z.literal(true), parentId: key }
export const capabilityCommand = z.discriminatedUnion('op', [
  z.object({ op: z.literal('read') }).strict(),
  z
    .object({ op: z.literal('draft'), revision, body: capabilityBody, replace: key.optional() })
    .strict(),
  z.object({ op: z.literal('reject'), revision, id: key }).strict(),
  z.object({ op: z.literal('approve'), revision, id: key, ...approval }).strict(),
  z
    .object({ op: z.literal('adopt'), revision, keys: z.array(key).min(1).max(48), ...approval })
    .strict(),
  z
    .object({
      op: z.literal('rollback'),
      revision,
      version: revision,
      scope: z.enum(['global', 'member']),
      ...approval
    })
    .strict()
])
export type CapabilityCommand = z.infer<typeof capabilityCommand>
export type CapabilityBody = z.infer<typeof capabilityBody>
export type Capability = CapabilityBody & { id: string; asset?: boolean }
export type Release = { version: number; at: string; reason: string; items: Capability[] }
export type CapabilitiesView = {
  revision: number
  parentId: string
  parentName: string
  global: Release[]
  member: Release[]
  drafts: Capability[]
  sharedMemory: string
  memberMemory: string
}
export function capabilityKey(item: CapabilityBody) {
  return `${item.kind}:${item.title.normalize('NFKC').trim().toLowerCase()}`
}
export function capabilityChanges(before: Capability[], after: Capability[]) {
  const versions = new Map(before.map((item) => [capabilityKey(item), item]))
  const next = new Map(after.map((item) => [capabilityKey(item), item]))
  return Array.from(new Set([...versions.keys(), ...next.keys()]))
    .filter((key) => versions.get(key)?.id !== next.get(key)?.id)
    .map((key) => ({ key, before: versions.get(key), after: next.get(key) }))
}
