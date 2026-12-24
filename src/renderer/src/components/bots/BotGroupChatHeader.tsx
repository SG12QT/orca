import { FolderOpen } from 'lucide-react'
import { botRefKey } from '@/lib/bot-hosts'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import { botGroupFaces } from '../../../../shared/bots/bot-group-face-layout'
import { BotGroupFaces } from './BotGroupFaces'
import { useBotGroupMembers } from './use-bot-group-members'

export function BotGroupChatHeader({
  group,
  title
}: {
  group: BotGroup
  title: string
}): React.JSX.Element {
  const members = useBotGroupMembers(group)
  return (
    <header
      data-bot-group-header=""
      className="@container/bot-chat-header relative flex h-10 shrink-0 items-center justify-center gap-1.5 px-2 [@container(height<15rem)]:h-8"
    >
      {members.length ? (
        <BotGroupFaces
          faces={botGroupFaces(members, botRefKey)}
          slot={24}
          className="size-pane-card-header"
        />
      ) : null}
      <h2
        className="truncate text-[length:min(var(--text-sm),var(--chat-ui-size))] font-medium text-chat-foreground @max-[20rem]/bot-chat-header:text-xs"
        title={title}
      >
        {title}
      </h2>
      {group.teamWorkspace && (
        <span
          className="flex min-w-0 max-w-[45%] items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground"
          title={group.teamWorkspace.path}
        >
          <FolderOpen className="size-3.5 shrink-0" />
          <span className="truncate" dir="rtl">
            <bdi>{group.teamWorkspace.path}</bdi>
          </span>
        </span>
      )}
    </header>
  )
}
