import type { ProjectHostSetupOption } from '@/lib/workspace/creation/project-host-setup-options'
import {
  LOCAL_EXECUTION_HOST_ID,
  toRuntimeExecutionHostId,
  toSshExecutionHostId,
  type ExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import { getManagedOrcadSshTargetId } from '../../../../../shared/execution-host/managed-orcad-execution-host'
import type { PublicKnownRuntimeEnvironment } from '../../../../../shared/remote-runtime/host-catalog/runtime-environments'

/** Keep the paired server's name even when the registry uses its SSH route. */
export function workspaceRunTargetHosts(
  hosts: readonly ProjectHostSetupOption[],
  environments: readonly PublicKnownRuntimeEnvironment[],
  selected?: ProjectHostSetupOption
): ProjectHostSetupOption[] {
  const names = new Map<ExecutionHostId, string>()
  for (const environment of environments) {
    names.set(toRuntimeExecutionHostId(environment.id), environment.name)
    const sshTarget = getManagedOrcadSshTargetId(environment)
    if (sshTarget) {
      names.set(toSshExecutionHostId(sshTarget), environment.name)
    }
  }

  const visible: ProjectHostSetupOption[] = []
  for (const host of hosts) {
    const name = names.get(host.hostId)
    if (name) {
      visible.push({ ...host, label: name })
    } else if (host.hostId === LOCAL_EXECUTION_HOST_ID || host === selected) {
      // Never hide the actual destination of an existing SSH-only checkout.
      visible.push(host)
    }
  }
  return visible
}
