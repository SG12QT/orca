import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it, expect } from 'vitest'
import { manageInstance } from './role-instance'
import { activeCapabilities, inheritCapabilities } from './project-capabilities'
import { collect, inbox, decide } from './project-review-inbox'
import { changeTasks } from '../../shared/bots/project-team-tasks'
import type { BotGroup } from '../../shared/bots/bot-group'
import type { TeamTask } from '../../shared/bots/project-team'
import type { RolePackage } from '../../shared/bots/role-package'

it('installs verified artifacts incrementally and rolls back without affecting descendants', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'orca-role-'))
  try {
    const root = join(dir, 'bots')
    const pack: RolePackage = {
      version: 1,
      role: 'reviewer',
      requires: [],
      at: 'fixture',
      items: [{ kind: 'skill', title: 'Tails', content: 'Test tails', source: 'unit' }]
    }
    const command = { op: 'install' as const, base: 0, botId: 'a', reviewed: true as const, pack }
    await expect(
      manageInstance(root, { ...command, pack: { ...pack, requires: ['linux', 'win32'] } })
    ).rejects.toThrow()
    const state = await manageInstance(root, command)
    expect(state.installed).toBe(1)
    const first = (await activeCapabilities(root, 'a'))?.items[0].files
    expect(first?.length).toBe(2)
    expect(await readFile(first![0], 'utf8')).toContain('Test tails')
    await inheritCapabilities(root, 'a', 'child')
    await expect(manageInstance(root, command)).rejects.toThrow()
    const flow = {
      kind: 'workflow' as const,
      title: 'Flow',
      content: 'inspect\nverify',
      source: 'unit'
    }
    await manageInstance(root, {
      ...command,
      base: 1,
      pack: { ...pack, version: 2, items: [...pack.items, flow] }
    })
    const next = await activeCapabilities(root, 'a')
    expect(next?.items[0].files).toEqual(first)
    expect(JSON.parse(await readFile(next!.items[1].files![0], 'utf8')).steps).toEqual([
      'inspect',
      'verify'
    ])
    const undo = await manageInstance(root, {
      op: 'restore',
      base: 2,
      version: 0,
      botId: 'a',
      reviewed: true
    })
    expect(undo.items).toEqual([])
    expect((await activeCapabilities(root, 'child'))?.items).toHaveLength(1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
it('deduplicates review capture and excludes secrets, rejection cannot re-enqueue', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'orca-review-'))
  try {
    const root = join(dir, 'bots')
    const task = {
      id: 2,
      title: 'Tails',
      botId: 'r',
      digestFor: 1,
      messageId: 'm',
      status: 'done'
    } as TeamTask
    const group = { id: 'g', teamWorkspace: { id: 'repo::/work' } } as BotGroup
    const text =
      '[skill] Review | Inspect tails\n[knowledge] Hidden | token=private\n[workflow] Flow | check → test\nTEAM_DONE'
    await collect(root, group, task, text)
    const rows = await inbox(root)
    expect(rows.map((r) => r.body.kind)).toEqual(['skill', 'workflow'])
    expect(rows[1].body.content).toBe('check\ntest')
    await decide(root, rows[0].id, 'rejected')
    await collect(root, group, task, text)
    expect(await inbox(root)).toHaveLength(1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
it('imports a workflow as ordered unstarted tasks, never grants execution rights', () => {
  const cmd = { kind: 'workflow' as const, title: 'X', botId: 'a', steps: ['A', 'B'] }
  const team = {
    mode: 'execution' as const,
    seats: [{ botId: 'a', role: 'dev', access: 'work' as const, approval: 'ask' as const }]
  }
  expect(changeTasks(team, cmd).map((t) => [t.status, t.dependsOn])).toEqual([
    ['draft', []],
    ['draft', [1]]
  ])
  expect(() => changeTasks({ ...team, seats: [] }, cmd)).toThrow()
})
