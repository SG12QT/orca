import { z } from 'zod'
import { capabilityBody } from './project-capabilities'

export const packageItem = capabilityBody
  .extend({ kind: z.enum(['knowledge', 'skill', 'workflow', 'duty', 'counterexample']) })
  .strict()
export type PackageItem = z.infer<typeof packageItem>
export const dependencies = ['linux', 'win32', 'x64', 'arm64', 'python', 'cann', 'npu'] as const
const definition = z
  .object({
    role: z.string().trim().min(1).max(80),
    items: z.array(packageItem).min(1).max(24),
    requires: z.array(z.enum(dependencies)).max(7)
  })
  .strict()
const version = z.number().int().nonnegative()
export const rolePackage = definition
  .extend({ version: z.number().int().positive(), at: z.string().min(1).max(64) })
  .strict()
export type RolePackage = z.infer<typeof rolePackage>
const key = z.string().min(1).max(256)
const checked = { reviewed: z.literal(true) }
const target = { botId: key, base: version, ...checked }
export const hubCommand = z.discriminatedUnion('op', [
  z.object({ op: z.literal('catalog') }).strict(),
  definition.extend({ op: z.literal('release'), base: version, ...checked }).strict(),
  z.object({ op: z.literal('inbox') }).strict(),
  z
    .object({ op: z.literal('collect'), groupId: key, taskId: version, messageId: key, ...checked })
    .strict(),
  z
    .object({
      op: z.literal('decision'),
      id: key,
      decision: z.enum(['rejected', 'private', 'published']),
      ...checked
    })
    .strict(),
  z.object({ op: z.literal('status'), botId: key }).strict(),
  z.object({ op: z.literal('install'), ...target, pack: rolePackage }).strict(),
  z.object({ op: z.literal('restore'), ...target, version }).strict()
])
export type HubCommand = z.infer<typeof hubCommand>
export type Candidate = {
  id: string
  repo: string
  botId: string
  groupId: string
  taskId: number
  origin: number
  messageId: string
  at: string
  body: PackageItem
  state: 'pending' | 'private' | 'rejected' | 'published'
}
export type ReviewInbox = { queue: Candidate[]; manual: { botId: string; count: number }[] }
export type RoleState = {
  supported: string[]
  version: number
  role?: string
  installed?: number
  items: PackageItem[]
  managed: string[]
  history: { version: number; at: string; reason: string; items: PackageItem[] }[]
}
export function entryKey(item: PackageItem) {
  return `${item.kind}:${item.title.normalize('NFKC').toLowerCase().trim()}`
}
export function portable(item: PackageItem) {
  const { kind, title, content, source } = item
  return { kind, title, content, source }
}
export function sameItem(a: PackageItem, b: PackageItem) {
  return JSON.stringify(portable(a)) === JSON.stringify(portable(b))
}
export function risks(item: PackageItem) {
  const body = [item.title, item.content, item.source].join('\n')
  return {
    secret:
      /-----BEGIN [^-\n]*PRIVATE KEY-----|(?:password|secret|token|api[-_ ]?key|\u5BC6\u94A5|\u5BC6\u7801)\s*[:=\uFF1A]\s*\S+|Bearer\s+\S{10,}/iu.test(
        body
      ),
    local: /(?:[a-z]:[\\/]|\/(?:home|root|workspace|Users)\/|(?:\d{1,3}\.){3}\d{1,3})/iu.test(body),
    weak: /\u5F85\u9A8C\u8BC1|\u8BC1\u636E\u4E0D\u8DB3|\u672A\u7ECF\u9A8C\u8BC1|unverified/iu.test(
      body
    )
  }
}
export function workflowSteps(content: string) {
  const steps = content
    .split(/\n+/u)
    .map((s) => s.replace(/^\s*(?:[-*]|\d+[.)\u3001])\s*/u, '').trim())
    .filter(Boolean)
  if (!steps.length || steps.length > 12 || steps.some((s) => s.length > 2500)) {
    throw new Error('工作流按行划分，限 1–12 步，每步最多 2500 字符')
  }
  return steps
}
