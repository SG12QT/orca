import { lazy, Suspense, useState } from 'react'
import { Library } from 'lucide-react'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import {
  APP_RAIL_ICON_SIZE,
  APP_RAIL_ICON_STROKE_WIDTH,
  AppRailButton,
  RailItem
} from '@/components/app-rail/AppRailButton'
import { CLOSE_WORKSPACE_BOARD_EVENT } from '@/components/sidebar/workspace-board/surface/useWorkspaceBoardPanel'
import { useTranslate } from '@/i18n/use-translate'

const Hub = lazy(() => import('./ResourceHubDialog'))

export function ResourceLauncher({ tabStop }: { tabStop: boolean }) {
  const [opened, show] = useState(false)
  const t = useTranslate()
  if (isPairedWebClientWindow()) {
    return null
  }
  const label = t('projectTeam.library', 'Resource center')
  return (
    <>
      <RailItem tooltip={label}>
        <AppRailButton
          itemId="resourceCenter"
          data-resource-launcher=""
          icon={
            <Library
              size={APP_RAIL_ICON_SIZE}
              strokeWidth={APP_RAIL_ICON_STROKE_WIDTH}
              aria-hidden
            />
          }
          label={label}
          tabStop={tabStop}
          aria-haspopup="dialog"
          pressed={opened}
          onClick={() => {
            window.dispatchEvent(new Event(CLOSE_WORKSPACE_BOARD_EVENT))
            show(true)
          }}
        />
      </RailItem>
      {opened && (
        <Suspense fallback={null}>
          <Hub onClose={() => show(false)} />
        </Suspense>
      )}
    </>
  )
}
