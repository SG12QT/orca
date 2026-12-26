import type { TeamPage } from './TeamPageNav'
import { useTranslate } from '@/i18n/use-translate'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import { seatFor } from '../../../../shared/bots/project-team'
export function useTeamSeatOptions() {
  const t = useTranslate()
  const approvals = {
    ask: t('projectTeam.ask', 'Ask for approval'),
    'accept-edits': t('projectTeam.acceptEdits', 'Accept edits automatically'),
    auto: t('projectTeam.auto', 'Approve automatically')
  }
  const accessLabels = {
    discussion: t('projectTeam.discuss', 'Discuss only'),
    review: t('projectTeam.review', 'Analyze and review'),
    work: t('projectTeam.work', 'Execute tasks')
  }

  return { approvals, accessLabels }
}
export function initialConfig(group: BotGroup) {
  return {
    parallelism: group.team?.parallelism,
    curatorBotId: group.team?.curatorBotId,
    autoReview: group.team?.autoReview,
    mode: group.team?.mode ?? 'discussion',
    seats: group.members.map((m) => seatFor(group.team, m.botId))
  }
}

export type Props = {
  page: TeamPage
  navigate: (page: TeamPage) => void
  group: BotGroup
  threadId?: string
  onChange: (next: BotGroup) => void
}
