import UsageAudit from './UsageAudit'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { HUB_PARTITION, resourceHubUrl } from '../../../../shared/bots/resource-hub'
import { Button } from '@/components/ui/button'
import { RailPage } from '@/components/rail-page/RailPage'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useTranslate } from '@/i18n/use-translate'
import { callBotRpc } from '@/lib/bot-hosts'

const OrganizationPage = lazy(() => import('./OrganizationPage'))
const TeamMonitor = lazy(() => import('./TeamMonitor'))
const TeamProfiles = lazy(() => import('./TeamProfiles'))
const RoleDesk = lazy(() => import('./RoleDesk'))
const tabs = {
  library: '资源库',
  review: '待我审核',
  releases: '全局角色与版本',
  delivery: '能力分发',
  kit: '配置研发 Bot'
}
export default function ResourceHubPage() {
  const monitor = useAppStoreKey('resourceCenterRequest', (r) => r?.monitor)
  const audit = useAppStoreKey('resourceCenterRequest', (r) => r?.audit)
  const org = useAppStoreKey('resourceCenterRequest', (r) => r?.organization)
  if (org) {
    return (
      <RailPage as="main" data-rail-page-focus-target="" aria-label="组织管理" tabIndex={-1}>
        <div className="min-h-0 flex-1 overflow-auto">
          <Suspense fallback={<div className="p-5">加载团队…</div>}>
            <OrganizationPage key={JSON.stringify(org)} target={org} />
          </Suspense>
        </div>
      </RailPage>
    )
  }
  if (monitor) {
    return (
      <RailPage as="main" data-rail-page-focus-target="" aria-label="团队监控" tabIndex={-1}>
        <div className="@container min-h-0 flex-1 overflow-auto">
          <Suspense fallback={<div className="p-4">正在加载团队…</div>}>
            <TeamMonitor />
          </Suspense>
        </div>
      </RailPage>
    )
  }
  return audit ? (
    <RailPage as="main" data-rail-page-focus-target="" aria-label="用量中心" tabIndex={-1}>
      <div className="min-h-0 flex-1 overflow-auto">
        <UsageAudit />
      </div>
    </RailPage>
  ) : (
    <ResourceLibrary />
  )
}
function ResourceLibrary() {
  const [tab, change] = useState<keyof typeof tabs>('library')
  const [configuring, setConfiguring] = useState(false)
  const request = useAppStoreKey('resourceCenterRequest')
  const t = useTranslate()
  const [phase, setPhase] = useState<'starting' | 'loading' | 'ready' | 'failed'>('starting')
  const view = useRef<Electron.WebviewTag | null>(null)
  useEffect(() => {
    if (phase !== 'starting') {
      return
    }
    let live = true
    void callBotRpc({ hostId: 'local' }, 'bots.project.resources', { action: 'library' })
      .then(() => {
        if (live) {
          setPhase('loading')
        }
      })
      .catch(() => {
        if (live) {
          setPhase('failed')
        }
      })
    return () => {
      live = false
    }
  }, [phase])
  const mount = phase === 'loading' || phase === 'ready'
  useEffect(() => {
    const guest = view.current
    if (!mount || !guest) {
      return
    }
    const failed = () => setPhase('failed')
    const timer = guest.src ? undefined : window.setTimeout(failed, 35_000)
    const ready = () => {
      window.clearTimeout(timer)
      setPhase('ready')
    }
    const error = (event: Electron.DidFailLoadEvent) => {
      if (event.isMainFrame && event.errorCode !== -3) {
        failed()
      }
    }
    guest.addEventListener('did-finish-load', ready)
    guest.addEventListener('did-fail-load', error)
    guest.addEventListener('render-process-gone', failed)
    const url = resourceHubUrl(request?.graph ?? false)
    if (!guest.src) {
      guest.src = url
    } else if (guest.getURL().split('?')[0] !== url.split('?')[0]) {
      void guest.loadURL(url).catch(() => {
        // A cancelled navigation must leave the existing editor intact.
        if (guest.isConnected && !guest.getURL()) {
          failed()
        }
      })
    }
    return () => {
      window.clearTimeout(timer)
      guest.removeEventListener('did-finish-load', ready)
      guest.removeEventListener('did-fail-load', error)
      guest.removeEventListener('render-process-gone', failed)
    }
  }, [mount, request])
  useEffect(() => {
    change('library')
  }, [request])
  const title = t('projectTeam.library', 'Resource center')
  return (
    <RailPage
      as="main"
      data-resource-hub=""
      aria-label={title}
      data-rail-page-focus-target=""
      tabIndex={-1}
      className="outline-none"
    >
      <div className="flex flex-wrap gap-1 border-b bg-worktree-sidebar px-4 py-2">
        {(Object.keys(tabs) as (keyof typeof tabs)[]).map((key) => (
          <Button
            key={key}
            size="sm"
            variant={key === tab ? 'secondary' : 'ghost'}
            aria-pressed={key === tab}
            disabled={configuring}
            onClick={() => change(key)}
          >
            {key === 'kit' ? t('projectTeam.kitOpen', 'Configure R&D bots') : tabs[key]}
          </Button>
        ))}
      </div>
      {tab !== 'library' && (
        <Suspense fallback={null}>
          {tab === 'kit' ? (
            <TeamProfiles busy={configuring} setBusy={setConfiguring} />
          ) : (
            <RoleDesk key={tab} view={tab} />
          )}
        </Suspense>
      )}
      <div hidden={tab !== 'library'} className="relative min-h-0 flex-1">
        {mount && (
          <webview
            ref={view}
            partition={HUB_PARTITION}
            title={title}
            className="flex h-full w-full"
          />
        )}
        {phase !== 'ready' && (
          <div
            className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-popover text-sm text-muted-foreground"
            role="status"
          >
            {phase === 'failed' ? (
              <>
                <span>
                  {t(
                    'projectTeam.loadingFailed',
                    'Could not open the local resource center. Check All-in-One and retry.'
                  )}
                </span>
                <Button size="sm" variant="outline" onClick={() => setPhase('starting')}>
                  {t('projectTeam.reload', 'Refresh')}
                </Button>
              </>
            ) : (
              t('projectTeam.startup', 'Opening resource center…')
            )}
          </div>
        )}
      </div>
    </RailPage>
  )
}
