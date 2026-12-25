import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import { useAppStore } from '@/store/index'
import { CLOSE_WORKSPACE_BOARD_EVENT } from '@/components/sidebar/workspace-board/surface/useWorkspaceBoardPanel'
import { navigateFromRail } from './app-rail-navigation'

export function openResourceCenter(
  graph?: boolean,
  audit = false,
  monitor = false,
  organization?: readonly [string, string]
): void {
  if (isPairedWebClientWindow()) {
    return
  }
  navigateFromRail(() => {
    if (useAppStore.getState().activeView === 'settings') {
      useAppStore.getState().closeSettingsPage()
    }
    window.dispatchEvent(new Event(CLOSE_WORKSPACE_BOARD_EVENT))
    useAppStore.getState().openResourceCenterPage(graph, audit, monitor, organization)
  })
}
