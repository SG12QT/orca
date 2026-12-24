import { session, type Session, type WebContents, type WebPreferences } from 'electron'
import { HUB_ORIGIN, HUB_PARTITION, resourceHubUrl } from '../../../shared/bots/resource-hub'
import {
  ORCA_BROWSER_GUEST_WEB_PREFERENCES,
  DNS_PREFETCH_DISABLED_ARGUMENT
} from '../../../shared/browser/guest-lifecycle/browser-guest-web-preferences'

let hub: Session | undefined

// The management UI belongs to this desktop, independent of worktree browser profiles or SSH routes.
export function prepareResourceGuest(prefs: WebPreferences, src: string) {
  if (src !== resourceHubUrl(false) && src !== resourceHubUrl(true)) {
    return false
  }
  if (!hub) {
    hub = session.fromPartition(HUB_PARTITION)
    hub.setPermissionCheckHandler(() => false)
    hub.setPermissionRequestHandler((_contents, _permission, cb) => cb(false))
    hub.webRequest.onBeforeRequest((details, cb) => {
      cb({
        cancel:
          !details.url.startsWith(`${HUB_ORIGIN}/`) &&
          !(details.resourceType === 'image' && details.url.startsWith('data:image/'))
      })
    })
  }
  for (const key of Object.keys(prefs)) {
    if (key !== 'zoomFactor') {
      Reflect.deleteProperty(prefs, key)
    }
  }
  Object.assign(prefs, { disablePopups: true }, ORCA_BROWSER_GUEST_WEB_PREFERENCES, {
    partition: HUB_PARTITION,
    additionalArguments: [DNS_PREFETCH_DISABLED_ARGUMENT],
    sandbox: true,
    contextIsolation: true,
    webSecurity: true,
    nodeIntegration: false,
    nodeIntegrationInSubFrames: false,
    nodeIntegrationInWorker: false,
    webviewTag: false,
    plugins: false,
    allowRunningInsecureContent: false,
    navigateOnDragDrop: false
  } satisfies WebPreferences)
  return true
}

export function attachResourceGuest(guest: WebContents) {
  if (!hub || guest.session !== hub) {
    return false
  }
  guest.setWindowOpenHandler(() => ({ action: 'deny' }))
  guest.on('will-navigate', (event, url) => {
    if (!url.startsWith(`${HUB_ORIGIN}/`)) {
      event.preventDefault()
    }
  })
  return true
}
