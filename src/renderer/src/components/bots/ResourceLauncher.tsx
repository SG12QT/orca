import { Library, ChartColumn } from 'lucide-react'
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
  usage = false
}: {
  tabStop: boolean
  usage?: boolean
}) {
  const requested = useAppStoreKey('resourceCenterRequest', (r) => !!r?.audit)
  const active = useAppStoreKey('activeView', (view) => view === 'resourceCenter')
  const t = useTranslate()
  if (isPairedWebClientWindow()) {
    return null
  }
  const Icon = usage ? ChartColumn : Library
  const label = usage ? '用量中心' : t('projectTeam.library', 'Resource center')
  return (
    <RailItem tooltip={label}>
      <AppRailButton
        itemId={usage ? 'usageCenter' : 'resourceCenter'}
        data-resource-launcher={usage ? undefined : ''}
        data-usage-launcher={usage ? '' : undefined}
        icon={
          <Icon size={APP_RAIL_ICON_SIZE} strokeWidth={APP_RAIL_ICON_STROKE_WIDTH} aria-hidden />
        }
        label={label}
        tabStop={tabStop}
        active={active && requested === usage}
        onClick={() => openResourceCenter(false, usage)}
      />
    </RailItem>
  )
}

export function useResourceItem() {
  const resourceItem = useAppStoreKey('resourceCenterRequest', (r) =>
    r?.audit ? 'usageCenter' : 'resourceCenter'
  )
  return { resourceItem, resources: !isPairedWebClientWindow() } as const
}
