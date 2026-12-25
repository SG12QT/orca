import { mkdtemp, readFile, mkdir, writeFile, rm, readdir, link } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { expect, it } from 'vitest'
import { inheritProjectProfile } from './project-inheritance'
import type { Bot } from '../../shared/bot-types'

it('copies independent duties and skill files without inheriting private memory, aliases or grants', async () => {
  const root = await mkdtemp(join(tmpdir(), 'orca-project-bot-'))
  try {
    const parent = { id: 'one', folder: 'original', hostId: 'local' } as Bot
    const home = join(root, parent.folder)
    const child = join(root, 'copy')
    const skill = join('skills', 'review')
    await mkdir(join(home, skill, 'references'), { recursive: true })
    await mkdir(child)
    await writeFile(join(home, 'bot.json'), JSON.stringify({ id: 'one', members: ['private'] }))
    await writeFile(join(home, 'MEMORY.md'), 'private')
    await writeFile(join(home, 'SOUL.md'), '# Global\n\nReview code')
    await writeFile(join(home, skill, 'SKILL.md'), 'Review steps')
    await writeFile(join(home, skill, 'references', 'example.md'), 'Example')
    const text = await inheritProjectProfile(parent, root, child, 'Child')
    expect(text).toBe('# Child\n\nReview code')
    expect(await readdir(child)).toEqual(['skills'])
    expect(await readFile(join(child, skill, 'references', 'example.md'), 'utf8')).toBe('Example')
    await writeFile(join(child, skill, 'SKILL.md'), 'local edits')
    expect(await readFile(join(home, skill, 'SKILL.md'), 'utf8')).toBe('Review steps')
    const specialist = {
      ...parent,
      id: 'two',
      folder: 'copy',
      teamRepoId: 'project-a',
      teamParentId: parent.id
    }
    await writeFile(join(child, 'bot.json'), JSON.stringify({ id: specialist.id }))
    await writeFile(join(child, 'SOUL.md'), '# Child\n\nReview PyPTO')
    await writeFile(join(child, 'MEMORY.md'), 'private project decisions')
    const target = join(root, 'reused')
    const copy = (source: string, destination: string) =>
      inheritProjectProfile(specialist, root, target, 'Reviewer', { source, destination })
    await expect(inheritProjectProfile(specialist, root, target, 'Reviewer')).rejects.toThrow()
    await expect(copy('unrelated', 'project-b')).rejects.toThrow()
    await expect(copy('project-a', 'project-a')).rejects.toThrow()
    expect(await copy('project-a', 'project-b')).toBe('# Reviewer\n\nReview PyPTO')
    expect(await readdir(target)).toEqual(['skills'])
    expect(await readFile(join(target, skill, 'SKILL.md'), 'utf8')).toBe('local edits')
    await writeFile(join(target, skill, 'SKILL.md'), 'second project')
    expect(await readFile(join(child, skill, 'SKILL.md'), 'utf8')).toBe('local edits')
    await link(join(home, 'MEMORY.md'), join(home, skill, 'leak.md'))
    await expect(
      inheritProjectProfile(parent, root, join(root, 'other'), 'Another')
    ).rejects.toThrow()
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
