import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import {
  capabilityCommand,
  capabilityKey,
  type CapabilityCommand
} from '../../shared/bots/project-capabilities'
import {
  activeCapabilities,
  capabilities,
  capabilityParent,
  inheritCapabilities
} from './project-capabilities'
import type { Bot } from '../../shared/bot-types'

it('keeps proposals private and pins approved versions until explicit adoption or rollback', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'orca-releases-'))
  const root = join(temp, 'bots')
  try {
    const run = (bot: string, command: CapabilityCommand) =>
      capabilities(root, bot, 'role', command)
    const body = {
      kind: 'knowledge' as const,
      title: 'Tiling',
      content: 'Validate tails',
      source: 'fixture'
    }
    const approved = { parentId: 'role', reviewed: true as const }
    const proposal = await run('a', { op: 'draft', revision: 0, body })
    const id = proposal.drafts[0].id
    expect(await activeCapabilities(root, 'role')).toBeUndefined()
    expect((await run('b', { op: 'read' })).drafts).toEqual([])
    const request = { op: 'approve' as const, revision: 1, id, ...approved }
    expect(capabilityCommand.safeParse({ ...request, reviewed: false }).success).toBe(false)
    await expect(run('b', request)).rejects.toThrow()
    await expect(run('a', { ...request, parentId: 'other' })).rejects.toThrow()
    const result = await Promise.allSettled([run('a', request), run('a', request)])
    expect(result.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect((await activeCapabilities(root, 'role'))?.items[0].content).toBe('Validate tails')
    expect(await activeCapabilities(root, 'a')).toBeUndefined()
    await inheritCapabilities(root, 'role', 'new')
    const review = await run('a', {
      op: 'draft',
      revision: 3,
      body: { ...body, kind: 'skill', title: 'Review' }
    })
    await run('a', { ...request, id: review.drafts[0].id, revision: 4 })
    await run('a', { ...approved, op: 'adopt', revision: 5, keys: [capabilityKey(body)] })
    expect((await activeCapabilities(root, 'a'))?.items.map((i) => i.title)).toEqual(['Tiling'])
    const reset = await run('a', {
      ...approved,
      op: 'rollback',
      scope: 'global',
      version: 0,
      revision: 6
    })
    expect(reset.global.map((v) => v.items.length)).toEqual([0, 1, 2, 0])
    expect((await activeCapabilities(root, 'new'))?.items).toHaveLength(1)
    expect((await activeCapabilities(root, 'a'))?.items).toHaveLength(1)
    await run('a', { ...approved, op: 'rollback', scope: 'member', version: 0, revision: 7 })
    expect((await activeCapabilities(root, 'a'))?.items).toEqual([])
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
})

it('rejects foreign projects and cyclic or inconsistent parent chains', () => {
  const bots = [
    { id: 'base' },
    { id: 'a', teamRepoId: 'A', teamParentId: 'base' },
    { id: 'b', teamRepoId: 'B', teamParentId: 'a' }
  ].map((v) => ({ ...v, hostId: 'local', agent: 'codex' })) as Bot[]
  expect(capabilityParent(bots, 'b', 'B').id).toBe('base')
  expect(() => capabilityParent(bots, 'b', 'A')).toThrow()
  expect(() =>
    capabilityParent([{ ...bots[0], agent: 'opencode' } as Bot, ...bots.slice(1)], 'b', 'B')
  ).toThrow()
  expect(() =>
    capabilityParent(
      [{ ...bots[0], teamParentId: 'b', teamRepoId: 'C' }, ...bots.slice(1)],
      'b',
      'B'
    )
  ).toThrow()
})
