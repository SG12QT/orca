import type { TeamAction } from '../../../../shared/bots/project-team'
import type { Props } from './team-seat-options'
import { Button } from '@/components/ui/button'
import { PmRunView } from './PmRunView'
import { HallDesk } from './HallDesk'
export function ManagedWork({
  group,
  page,
  navigate,
  save,
  saving,
  error
}: Pick<Props, 'group' | 'page' | 'navigate'> & {
  saving: boolean
  error: string
  save: (a: TeamAction) => Promise<boolean>
}) {
  if (group.team?.pm || group.team?.hall) {
    if (page === 'chat') {
      return (
        <Button size="sm" variant="outline" onClick={() => navigate('leader')}>
          {group.team.pm ? '返回项目经理' : '返回联合计划'}
        </Button>
      )
    }
    if (group.team.pm) {
      return (
        <PmRunView
          team={group.team}
          raw={() => navigate('chat')}
          send={(input) => void save({ kind: 'pm', input })}
          saving={saving}
          error={error}
        />
      )
    }
    return (
      <HallDesk
        group={group}
        team={group.team}
        raw={() => navigate('chat')}
        send={(input) => void save({ kind: 'hall', input })}
        saving={saving}
        error={error}
      />
    )
  }

  return null
}
