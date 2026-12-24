import { lazy, Suspense, useState } from 'react'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import { Library } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
const Hub = lazy(() => import('./ResourceHubDialog'))
export function ResourceLauncher({ onOpen }: { onOpen: () => void }) {
  const [opened, show] = useState(false)
  const t = useTranslate()
  if (isPairedWebClientWindow()) {
    return null
  }
  return (
    <>
      <Button
        variant="ghost"
        size="xs"
        className="mx-2 my-1 h-8 shrink-0 justify-start"
        data-resource-launcher=""
        onClick={() => {
          onOpen()
          show(true)
        }}
      >
        <Library className="mr-1 size-4" />
        {t('projectTeam.library', 'Resource center')}
      </Button>
      {opened && (
        <Suspense fallback={null}>
          <Hub onClose={() => show(false)} />
        </Suspense>
      )}
    </>
  )
}
