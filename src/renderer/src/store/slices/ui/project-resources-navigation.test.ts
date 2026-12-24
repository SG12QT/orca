import { expect, it } from 'vitest'
import { useAppStore } from '@/store/index'
import { applyWorktreeNavViewEntry } from '@/lib/workspace/activation/worktree-nav-view-history-replay'

it('distinguishes identical workspace IDs across hosts and replays the correct project', () => {
  const local = { id: 'demo::/demo', path: '/demo', hostId: 'local' } as const
  const remote = { ...local, hostId: 'runtime:other' } as const
  useAppStore.setState({
    activeView: 'terminal',
    worktreeNavHistory: [],
    worktreeNavHistoryIndex: -1
  })
  const state = useAppStore.getState
  state().openProjectResources(local)
  state().openProjectResources(local)
  state().openProjectResources(remote)
  expect(state().worktreeNavHistory).toEqual(
    [local, remote].map((target) => ({ kind: 'project-resources', target }))
  )
  expect(state().projectResourceTarget).toEqual(remote)
  applyWorktreeNavViewEntry({ kind: 'project-resources', target: local })
  expect(state().projectResourceTarget).toEqual(local)
  expect(state().activeView).toBe('projectResources')
  expect(state().worktreeNavHistory).toHaveLength(2)
  state().closeProjectResources()
  expect(state().activeView).toBe('terminal')
})
