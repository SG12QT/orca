import {
  LibraryCatalog,
  ResourceReference,
  type ProjectResources
} from '../../shared/bots/project-resources'
import { botsRootFolder } from './bot-home'
import { capabilities, capabilityParent } from './project-capabilities'
import { ensureDesktopHub } from './desktop-resource-hub'
import { getRepoIdFromWorktreeId } from '../../shared/worktree/id'
import { resolveBotWorkspace } from './bot-group-workspace'
import type { BotGroupRuntime } from './bot-group-runtime'

export async function readLocalLibrary(
  query: Extract<ProjectResources, { action: 'library' | 'preview' }>
) {
  await ensureDesktopHub()
  const base = 'http://127.0.0.1:8100/api/orca/'
  const endpoint =
    query.action === 'library' ? 'library' : `reference?id=${encodeURIComponent(query.id)}`
  const response = await fetch(base + endpoint, {
    redirect: 'error',
    signal: AbortSignal.timeout(6000)
  })
  if (!response.ok) {
    throw new Error(`All-in-One · HTTP ${response.status}`)
  }
  const data: unknown = await response.json()
  if (query.action === 'library') {
    return LibraryCatalog.parse(data)
  }
  const reference = ResourceReference.parse(data)
  if (reference.id !== query.id) {
    throw new Error('Resource changed')
  }
  return reference
}

export async function projectCapabilities(
  groups: BotGroupRuntime,
  query: Extract<ProjectResources, { action: 'capabilities' }>
) {
  await resolveBotWorkspace(groups.runtime, query.workspaceId)
  const repo = getRepoIdFromWorktreeId(query.workspaceId)
  const parent = capabilityParent(groups.runtime.bots.list(), query.botId, repo)
  const sharedMemory = groups.store.readTeamContext(repo, '').memory
  const memberMemory = groups.store.readTeamContext(repo, query.botId).memory
  const state = await capabilities(botsRootFolder(), query.botId, parent.id, query.command)
  return { ...state, parentName: parent.name, sharedMemory, memberMemory }
}

export async function projectResources(
  groups: BotGroupRuntime,
  query: Extract<ProjectResources, { action: 'save' | 'read' }>
) {
  await resolveBotWorkspace(groups.runtime, query.workspaceId)
  const repo = getRepoIdFromWorktreeId(query.workspaceId)
  const saved = groups.store.readTeamContext(repo, '')
  if (query.action === 'read') {
    return { revision: saved.revision, resources: saved.resources ?? [] }
  }
  if (query.revision !== saved.revision) {
    throw new Error('项目资源已变动，请重新打开后再保存')
  }
  const next = groups.store.saveTeamContext(repo, '', { ...saved, resources: query.resources })
  return { revision: next.revision, resources: next.resources ?? [] }
}
