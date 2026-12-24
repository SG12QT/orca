import { lazy, Suspense, useState } from 'react'
import { Library } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
const Center = lazy(() => import('./ResourceCenter'))
export function ResourceLauncher() {
  const [open, set] = useState(false)
  const t = useTranslate()
  return (
    <>
      <Button
        variant="ghost"
        size="xs"
        className="mx-2 mt-1 h-8 shrink-0 justify-start"
        onClick={() => set(true)}
      >
        <Library className="size-4" />
        {t('projectTeam.library', 'Resource center')}
      </Button>
      {open && (
        <Suspense fallback={null}>
          <Center onClose={() => set(false)} />
        </Suspense>
      )}
    </>
  )
}
