import { Library } from 'lucide-react'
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

export function ResourceLauncher({ tabStop }: { tabStop: boolean }) {
  const active = useAppStoreKey('activeView', (view) => view === 'resourceCenter')
  const t = useTranslate()
  if (isPairedWebClientWindow()) {
    return null
  }
  const label = t('projectTeam.library', 'Resource center')
  return (
    <RailItem tooltip={label}>
      <AppRailButton
        itemId="resourceCenter"
        data-resource-launcher=""
        icon={
          <Library size={APP_RAIL_ICON_SIZE} strokeWidth={APP_RAIL_ICON_STROKE_WIDTH} aria-hidden />
        }
        label={label}
        tabStop={tabStop}
        active={active}
        onClick={() => openResourceCenter()}
      />
    </RailItem>
  )
}
