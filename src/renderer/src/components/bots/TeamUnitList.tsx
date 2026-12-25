import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import type { Unit, Library } from '../../../../shared/bots/leader-schema'
import { callBotRpc, type BotOnHost } from '@/lib/bot-hosts'
export function TeamUnitList({
  unitHost,
  enabled,
  saving,
  selectUnit
}: {
  unitHost: BotOnHost['hostId']
  enabled: boolean
  saving: boolean
  selectUnit: (u: Unit) => void
}) {
  const [units, updateUnits] = useState<Unit[]>([])

  useEffect(() => {
    if (!enabled) {
      return
    }
    let live = true
    void callBotRpc<Library>({ hostId: unitHost }, 'bots.project.resources', { action: 'units' })
      .then((data) => {
        if (live) {
          updateUnits(data.units)
        }
      })
      .catch(() => {
        if (live) {
          updateUnits([])
        }
      })
    return () => {
      live = false
    }
  }, [enabled, unitHost])
  return (
    <>
      {' '}
      {units.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          团队名录
          {units.map((u) => (
            <Button
              key={u.name}
              size="xs"
              variant="outline"
              disabled={saving}
              onClick={() => selectUnit(u)}
            >
              {u.name}
            </Button>
          ))}
        </div>
      )}
    </>
  )
}
