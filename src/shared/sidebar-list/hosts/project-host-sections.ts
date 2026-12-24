import type { Row } from '../row-types'
import type { HostSectionOption } from './host-section-rows'
import {
  LOCAL_EXECUTION_HOST_ID,
  toRuntimeExecutionHostId,
  toSshExecutionHostId,
  type ExecutionHostId
} from '../../execution-host/execution-host'
import { getManagedOrcadSshTargetId } from '../../execution-host/managed-orcad-execution-host'
import {
  isUserManagedRuntimeEnvironment,
  type PublicKnownRuntimeEnvironment
} from '../../remote-runtime/host-catalog/runtime-environments'

export type ProjectHostSection = {
  id: ExecutionHostId
  name?: string
  sshAlias?: ExecutionHostId
}

/** Pairing order is stable across reconnects. A user drag takes precedence. */
export function projectHostSections(
  environments: readonly PublicKnownRuntimeEnvironment[],
  order: readonly ExecutionHostId[]
): ProjectHostSection[] {
  const hosts: ProjectHostSection[] = [{ id: LOCAL_EXECUTION_HOST_ID }]
  for (const env of environments
    .filter(isUserManagedRuntimeEnvironment)
    .sort((a, b) => a.createdAt - b.createdAt)) {
    const target = getManagedOrcadSshTargetId(env)
    hosts.push({
      id: toRuntimeExecutionHostId(env.id),
      name: env.name,
      ...(target ? { sshAlias: toSshExecutionHostId(target) } : {})
    })
  }
  const ranks = new Map(order.map((id, rank) => [id, rank]))
  return hosts.sort((a, b) => (ranks.get(a.id) ?? order.length) - (ranks.get(b.id) ?? order.length))
}

/** Keep each project's action target when a paired machine also owns SSH checkouts. */
export function applyProjectHostSections(
  sections: readonly ProjectHostSection[],
  options: Map<ExecutionHostId, HostSectionOption>,
  rows: Map<ExecutionHostId, Row[]>
): void {
  for (const { id, name, sshAlias } of sections) {
    const host = options.get(id)
    if (host) {
      options.set(id, { ...host, label: name ?? host.label, detail: '' })
    } else if (name) {
      options.set(id, { id, kind: 'runtime', label: name, detail: '', health: 'connecting' })
    }
    const hostRows = rows.get(id) ?? []
    if (sshAlias) {
      for (const row of rows.get(sshAlias) ?? []) {
        hostRows.push(row.type === 'header' && !row.hostId ? { ...row, hostId: sshAlias } : row)
      }
    }
    rows.set(id, hostRows)
  }
}
