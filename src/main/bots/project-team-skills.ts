import { lstat, readdir, realpath } from 'node:fs/promises'
import { join } from 'node:path'

const roots = ['.agents', '.codex', '.gemini', '.opencode', '.claude']

async function directory(path: string) {
  const entry = await lstat(path).catch(() => undefined)
  return entry?.isDirectory() && !entry.isSymbolicLink()
}

// Never import another checkout via a linked skills directory.
export async function workspaceSkills(workspace: string): Promise<string[]> {
  const base = await realpath(workspace)
  const skills: string[] = []
  let budget = 1024
  async function visit(parts: string[], depth: number): Promise<void> {
    if (--budget < 0 || skills.length >= 256) {
      return
    }
    const path = join(base, ...parts)
    const entries = await readdir(path, { withFileTypes: true }).catch(() => [])
    if (entries.some((e) => e.isFile() && e.name === 'SKILL.md')) {
      const key = [...parts, 'SKILL.md'].join('/')
      if (key.length <= 512 && !/\p{Cc}/u.test(key)) {
        skills.push(key)
      }
      return
    }
    if (depth === 0) {
      return
    }
    for (const entry of entries) {
      if (budget <= 0 || skills.length >= 256) {
        break
      }
      if (entry.isDirectory() && !entry.isSymbolicLink() && !entry.name.startsWith('.')) {
        await visit([...parts, entry.name], depth - 1)
      }
    }
  }
  for (const root of roots) {
    if ((await directory(join(base, root))) && (await directory(join(base, root, 'skills')))) {
      await visit([root, 'skills'], 5)
    }
  }
  return skills.sort()
}
