import { callBotRpc } from '@/lib/bot-hosts'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { Candidate, HubCommand, PackageItem } from '../../../../shared/bots/role-package'
export type Source = Candidate & { hostId: ExecutionHostId }
export const kinds: Record<PackageItem['kind'], string> = {
  knowledge: '知识',
  skill: 'Skill',
  workflow: 'Workflow',
  duty: '职责补充',
  counterexample: '反例'
}
export function manage<T>(hostId: ExecutionHostId, command: HubCommand) {
  return callBotRpc<T>({ hostId }, 'bots.project.resources', { action: 'hub', command })
}
export const normalize = (text: string) => text.trim().normalize('NFKC').toLowerCase()
