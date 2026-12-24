import type { Dispatch, SetStateAction } from 'react'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { Bot } from '../../../../shared/bot-types'
import { useTranslate } from '@/i18n/use-translate'
import { botRefKey } from '@/lib/bot-hosts'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { BotAvatar } from './BotAvatar'
import { useBotHostLabel } from './use-bot-host-label'
import { useBotPurposes } from './use-bot-purposes'
type Setter = Dispatch<SetStateAction<string[]>>
type Props = {
  bots: readonly Bot[]
  hostId: ExecutionHostId
  saving: boolean
  picked: string[]
  setPicked: Setter
  derive: string[]
  setDerive: Setter
}
function toggle(set: Setter, key: string) {
  set((old) => (old.includes(key) ? old.filter((k) => k !== key) : [...old, key]))
}
function Member({
  bot,
  hostId,
  saving,
  picked,
  setPicked,
  derive,
  setDerive,
  purpose
}: Omit<Props, 'bots'> & { bot: Bot; purpose?: string | null }) {
  const t = useTranslate()
  const host = useBotHostLabel(bot.hostId)
  const key = botRefKey(bot)
  const remote = bot.hostId !== hostId
  const active = picked.includes(key)
  const deriveBot = derive.includes(bot.id)
  return (
    <div className="flex items-center gap-2 border-b px-3 py-2 last:border-0">
      <label className="flex min-w-0 flex-1 items-center gap-2">
        <Checkbox
          disabled={saving}
          checked={active}
          onCheckedChange={() => toggle(setPicked, key)}
        />
        <BotAvatar bot={bot} className="size-7" />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{bot.name}</span>
          <span
            className="block truncate text-xs text-muted-foreground"
            title={purpose ?? undefined}
          >
            {[host, bot.agent, bot.launch?.model, purpose].filter(Boolean).join(' · ')}
          </span>
        </span>
      </label>
      {remote ? (
        <span className="text-xs text-muted-foreground">
          {t('projectTeam.discuss', 'Discuss only')}
        </span>
      ) : bot.teamRepoId ? (
        <span className="text-xs text-muted-foreground">{t('projectTeam.local', 'Project')}</span>
      ) : (
        !bot.projectId &&
        active && (
          <Button
            size="xs"
            variant="secondary"
            aria-pressed={deriveBot}
            disabled={saving}
            onClick={() => toggle(setDerive, bot.id)}
          >
            {deriveBot
              ? t('projectTeam.derive', 'Derive project bot')
              : t('projectTeam.global', 'Reuse global')}
          </Button>
        )
      )}
    </div>
  )
}
export function TeamRosterPicker({ bots, ...rest }: Props) {
  const t = useTranslate()
  const purposes = useBotPurposes()
  if (!bots.length) {
    return null
  }
  return (
    <>
      <div className="max-h-72 overflow-y-auto rounded-md border scrollbar-sleek">
        {bots.map((bot) => (
          <Member key={botRefKey(bot)} bot={bot} purpose={purposes.get(botRefKey(bot))} {...rest} />
        ))}
      </div>
      {bots.some((bot) => rest.picked.includes(botRefKey(bot)) && bot.hostId !== rest.hostId) && (
        <p className="text-xs text-muted-foreground">
          {t(
            'projectTeam.remoteNotice',
            'Include a bot on the project host. Paired bots receive discussion text in their Home chats, not project access or tasks.'
          )}
        </p>
      )}
    </>
  )
}
