import { Library, ChartColumn, Activity } from 'lucide-react'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import {
  APP_RAIL_ICON_SIZE,
  APP_RAIL_ICON_STROKE_WIDTH,
  AppRailButton,
  RailItem
} from '@/components/app-rail/AppRailButton'
import { openResourceCenter } from '@/components/app-rail/open-resource-center'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStoreKey } from '@/store/use-app-store-keys'

export function ResourceLauncher({
  tabStop,
  usage = false,
  monitor = false
}: {
  tabStop: boolean
  usage?: boolean
  monitor?: boolean
}) {
  const { resourceItem } = useResourceItem()
  const item = monitor ? 'teamMonitor' : usage ? 'usageCenter' : 'resourceCenter'
  const active = useAppStoreKey('activeView', (view) => view === 'resourceCenter')
  const t = useTranslate()
  if (isPairedWebClientWindow()) {
    return null
  }
  const Icon = monitor ? Activity : usage ? ChartColumn : Library
  const label = monitor
    ? '团队监控'
    : usage
      ? '用量中心'
      : t('projectTeam.library', 'Resource center')
  return (
    <RailItem tooltip={label}>
      <AppRailButton
        itemId={item}
        data-team-launcher={monitor ? '' : undefined}
        data-resource-launcher={usage || monitor ? undefined : ''}
        data-usage-launcher={usage ? '' : undefined}
        icon={
          <Icon size={APP_RAIL_ICON_SIZE} strokeWidth={APP_RAIL_ICON_STROKE_WIDTH} aria-hidden />
        }
        label={label}
        tabStop={tabStop}
        active={active && resourceItem === item}
        onClick={() => openResourceCenter(false, usage, monitor)}
      />
    </RailItem>
  )
}

export function useResourceItem() {
  const resourceItem = useAppStoreKey('resourceCenterRequest', (r) =>
    r?.organization
      ? null
      : r?.monitor
        ? 'teamMonitor'
        : r?.audit
          ? 'usageCenter'
          : 'resourceCenter'
  )
  return { resourceItem, resources: !isPairedWebClientWindow() } as const
}
