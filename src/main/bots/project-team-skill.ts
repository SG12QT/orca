import { z } from 'zod'
import { readLocalLibrary } from './project-resources'

const file = z.object({
  path: z
    .string()
    .max(240)
    .regex(/^(agents|scripts|references|assets)\/[a-zA-Z0-9_-]+\.(md|yaml|yml|txt|json|py|js|sh)$/)
})
const skill = z.object({
  name: z.string(),
  enabled: z.literal(true),
  content: z.string().min(1).max(64000),
  files: z.array(file).max(32),
  revision: z.union([z.string(), z.number()])
})
async function read(path: string): Promise<unknown> {
  const response = await fetch(`http://127.0.0.1:8100/api/skills/${path}`, {
    redirect: 'error',
    signal: AbortSignal.timeout(8000)
  })
  if (!response.ok) {
    throw new Error(`All-in-One · HTTP ${response.status}`)
  }
  return response.json()
}

export async function readTeamSkill(name: string) {
  const catalog = await readLocalLibrary({ action: 'library' })
  if (!('items' in catalog)) {
    throw new Error('Missing catalog')
  }
  const matches = catalog.items.filter((s) => s.kind === 'skill' && s.name === name)
  if (matches.length !== 1) {
    throw new Error(`Skill not found or ambiguous: ${name}`)
  }
  const key = encodeURIComponent(matches[0].id.slice(6))
  const info = skill.parse(await read(key))
  if (info.name !== name || info.files.length !== matches[0].files) {
    throw new Error('Skill changed')
  }
  const bundle = await Promise.all(
    info.files.map(async ({ path }) => {
      const data = z
        .object({ content: z.string().max(128000) })
        .parse(await read(`${key}/file?path=${encodeURIComponent(path)}`))
      return { path, content: data.content }
    })
  )
  if (skill.parse(await read(key)).revision !== info.revision) {
    throw new Error('Skill changed')
  }
  return [...bundle, { path: 'SKILL.md', content: info.content }]
}
