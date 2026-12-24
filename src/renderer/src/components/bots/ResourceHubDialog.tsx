import { useEffect, useRef, useState } from 'react'
import { BookOpen } from 'lucide-react'
import { HUB_PARTITION, resourceHubUrl } from '../../../../shared/bots/resource-hub'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { useTranslate } from '@/i18n/use-translate'
import { callBotRpc } from '@/lib/bot-hosts'

export default function ResourceHubDialog({
  graph = false,
  onClose
}: {
  graph?: boolean
  onClose: () => void
}) {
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
    const timer = window.setTimeout(failed, 35_000)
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
    guest.src = resourceHubUrl(graph)
    return () => {
      window.clearTimeout(timer)
      guest.removeEventListener('did-finish-load', ready)
      guest.removeEventListener('did-fail-load', error)
      guest.removeEventListener('render-process-gone', failed)
    }
  }, [mount, graph])
  const title = graph
    ? t('projectTeam.graph', 'Resource graph')
    : t('projectTeam.library', 'Resource center')
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose()
        }
      }}
    >
      <DialogContent
        data-resource-hub=""
        surface="opaque-panel"
        aria-describedby={undefined}
        onPointerDownOutside={(e) => e.preventDefault()}
        className="flex h-[92vh] w-[96vw] flex-col overflow-hidden sm:max-w-[96vw]"
      >
        <div className="flex h-12 shrink-0 items-center gap-2 border-b px-5">
          <BookOpen className="size-4" />
          <DialogTitle>{title}</DialogTitle>
        </div>
        <div className="relative min-h-0 flex-1">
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
      </DialogContent>
    </Dialog>
  )
}
