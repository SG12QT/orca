import type { Dispatch, SetStateAction } from 'react'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { Bot } from '../../../../shared/bot-types'
import { useTranslate } from '@/i18n/use-translate'
import { botRefKey } from '@/lib/bot-hosts'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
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
  origin: (bot: Bot) => Bot | undefined
  globalIds: string[]
  setGlobalIds: Setter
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
  origin,
  globalIds,
  setGlobalIds,
  purpose
}: Omit<Props, 'bots'> & { bot: Bot; purpose?: string | null }) {
  const t = useTranslate()
  const host = useBotHostLabel(bot.hostId)
  const key = botRefKey(bot)
  const remote = bot.hostId !== hostId
  const active = picked.includes(key)
  const parent = origin(bot)
  const useGlobal = !!parent && globalIds.includes(bot.id)
  const scope = bot.teamRepoId
    ? t('projectTeam.reuseMember', 'Use project bot')
    : t('projectTeam.derive', 'Derive project bot')
  return (
    <div className="flex items-center gap-2 border-b px-3 py-2 last:border-0">
      <label className="flex min-w-0 flex-1 items-center gap-2">
        <Checkbox
          disabled={saving}
          checked={active}
          onCheckedChange={() => {
            if (active) {
              setGlobalIds((old) => old.filter((v) => v !== bot.id))
            }
            toggle(setPicked, key)
          }}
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
      ) : parent && active ? (
        <Select
          disabled={saving}
          value={useGlobal ? 'global' : 'project'}
          onValueChange={(v) =>
            setGlobalIds((old) =>
              v === 'global'
                ? [...old.filter((id) => id !== bot.id), bot.id]
                : old.filter((id) => id !== bot.id)
            )
          }
        >
          <SelectTrigger aria-label={bot.name} className="h-7 max-w-[48%] text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="project">{scope}</SelectItem>
            <SelectItem value="global">
              {t('projectTeam.global', 'Reuse global')} · {parent.name}
            </SelectItem>
          </SelectContent>
        </Select>
      ) : (
        <span className="shrink-0 text-xs text-muted-foreground">
          {bot.teamRepoId
            ? scope
            : parent
              ? t('projectTeam.autoDerive', 'Derive on creation')
              : t('projectTeam.global', 'Reuse global')}
        </span>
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
