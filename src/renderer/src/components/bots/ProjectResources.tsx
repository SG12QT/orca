import { useEffect, useState } from 'react'
import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import { BookOpen, Files, Plus, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogHeader,
  DialogFooter,
  DialogDescription
} from '@/components/ui/dialog'
import { Editor, type Draft } from './ProjectResourceEditor'
import { useTranslate } from '@/i18n/use-translate'
import { readProjectBindings } from './read-project-bindings'
import { callBotRpc } from '@/lib/bot-hosts'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import { useBots } from '@/lib/bot-catalog'
import { useBotGroups } from '@/lib/bot-group-list'
import { getRepoIdFromWorktreeId } from '../../../../shared/worktree/id'
import type { ProjectBindings, ResourceReference } from '../../../../shared/bots/project-resources'
import { botErrorText } from './bot-presentation'
import { ProjectContextDialog } from './ProjectContextDialog'
import type { TeamTarget } from './ProjectTeamMenu'
import ResourceCenter from './ResourceCenter'

const rpc = 'bots.project.resources'
const isLocal = (ref: ResourceReference) => /^[a-z]+:project-local-/.test(ref.id)
function Memory({ target, onSaved }: { target: TeamTarget; onSaved: () => void }) {
  const room = useBotGroups(true).find(
    (g) =>
      g.hostId === target.hostId &&
      g.teamWorkspace &&
      getRepoIdFromWorktreeId(g.teamWorkspace.id) === getRepoIdFromWorktreeId(target.id)
  )
  const roster = useBots(true, 'roster')
  if (!room) {
    return null
  }
  const bots = roster.filter(
    (bot) => bot.hostId === target.hostId && room.members.some((m) => m.botId === bot.id)
  )
  return <ProjectContextDialog group={room} bots={bots} onSaved={onSaved} />
}

export default function ProjectResources({
  target,
  onClose
}: {
  target: TeamTarget
  onClose: () => void
}) {
  const t = useTranslate()
  const [data, setData] = useState<ProjectBindings>()
  const [selected, select] = useState('')
  const [draft, edit] = useState<Draft>()
  const [catalog, browse] = useState<string>()
  const [error, fail] = useState('')
  const [busy, saving] = useState(false)
  const [confirm, ask] = useState(false)
  const [reload, refresh] = useState(0)
  const desktop = !isPairedWebClientWindow()
  const types: Record<string, string> = {
    knowledge: t('projectTeam.knowledge', 'Knowledge'),
    skill: 'Skill',
    workflow: 'Workflow',
    resource: t('projectTeam.material', 'References')
  }
  const items = data?.resources ?? []
  const current = items.find((ref) => ref.id === selected) ?? items[0]
  const used = items.reduce((n, r) => n + r.text.length, 0)
  const limit = t(
    'projectTeam.tooLarge',
    'The project limit is 16 resources and 32,000 characters in total.'
  )
  useEffect(() => {
    if (catalog !== undefined) {
      return
    }
    let live = true
    const request = new AbortController()
    fail('')
    ask(false)
    void readProjectBindings(target, request.signal)
      .then((value) => {
        if (live) {
          setData(value)
        }
      })
      .catch((e: unknown) => {
        if (live) {
          fail(botErrorText(e))
        }
      })
    return () => {
      live = false
      request.abort()
    }
  }, [target, reload, catalog])
  function retry() {
    setData(undefined)
    refresh((n) => n + 1)
  }
  async function save(value?: Draft) {
    if (!data || busy) {
      return
    }
    const id = value
      ? (value.id ?? `${value.kind}:project-local-${createNonSecureContextUuid()}`)
      : current?.id
    if (!id) {
      return
    }
    const resources = items.filter((ref) => ref.id !== id)
    if (value) {
      const now = new Date().toISOString()
      resources.push({
        id,
        name: value.name.trim(),
        version: now.slice(0, 10),
        updated: now,
        text: value.text,
        truncated: false
      })
    }
    if (resources.length > 16 || resources.reduce((n, r) => n + r.text.length, 0) > 32000) {
      fail(limit)
      return
    }
    saving(true)
    try {
      const result = await callBotRpc<ProjectBindings>(target, rpc, {
        action: 'save',
        workspaceId: target.id,
        revision: data.revision,
        resources
      })
      setData(result)
      select(value ? id : '')
      ask(false)
      edit(undefined)
      fail('')
    } catch (e) {
      fail(botErrorText(e))
    } finally {
      saving(false)
    }
  }
  if (catalog !== undefined) {
    return (
      <ResourceCenter
        target={target}
        initialId={catalog}
        initialBindings={data}
        onOpenPage={onClose}
        onClose={() => {
          setData(undefined)
          browse(undefined)
        }}
      />
    )
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy && !draft) {
          onClose()
        }
      }}
    >
      <DialogContent data-project-resources="" scrollable className="max-h-[88vh] sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center">
            <BookOpen className="mr-2 size-4" />
            {t('projectTeam.resources', 'Project resources')}
          </DialogTitle>
          <DialogDescription className="break-all">{target.path}</DialogDescription>
        </DialogHeader>
        {draft ? (
          <Editor draft={draft} edit={edit} busy={busy} types={types} />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-auto text-sm font-medium">
                {t('projectTeam.scopeAll', 'Added to this project')} {data ? items.length : '…'}
              </span>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={t('projectTeam.reload', 'Refresh')}
                disabled={busy}
                onClick={retry}
              >
                <RefreshCw className="size-3.5" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!data || busy || items.length >= 16}
                onClick={() => {
                  ask(false)
                  edit({ name: '', text: '', kind: 'knowledge' })
                }}
              >
                <Plus className="size-3.5" />
                {t('projectTeam.newPrivate', 'New project resource')}
              </Button>
              {desktop && (
                <Button
                  size="sm"
                  disabled={!data || busy || items.length >= 16}
                  data-project-browse=""
                  onClick={() => browse('')}
                >
                  <Files className="size-3.5" />
                  {t('projectTeam.fromLibrary', 'Add from library')}
                </Button>
              )}
            </div>
            {data && !current && (
              <div
                data-project-empty=""
                className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-6 py-12 text-center"
              >
                <BookOpen className="mb-1 size-6 text-muted-foreground" />
                <p className="text-sm font-medium">
                  {t('projectTeam.noResources', 'No resources in this project yet')}
                </p>
                <p className="text-xs text-muted-foreground">
                  {desktop
                    ? t(
                        'projectTeam.emptyHint',
                        'Add a snapshot from the global library or write a resource just for this project.'
                      )
                    : t(
                        'projectTeam.localHint',
                        'Text is shared with the teams in this project only. It is not published to the global library.'
                      )}
                </p>
              </div>
            )}
            {current && (
              <div className="grid min-h-0 overflow-hidden rounded-lg border sm:grid-cols-[38%_62%]">
                <div className="max-h-40 overflow-y-auto border-r p-1 scrollbar-sleek sm:max-h-[42vh]">
                  {items.map((ref) => (
                    <Button
                      key={ref.id}
                      disabled={busy}
                      variant={ref.id === current.id ? 'secondary' : 'ghost'}
                      className="h-auto w-full justify-start text-left"
                      onClick={() => {
                        ask(false)
                        select(ref.id)
                      }}
                    >
                      <span className="min-w-0 py-1">
                        <span className="block truncate">{ref.name}</span>
                        <span className="text-xs font-normal text-muted-foreground">
                          {types[ref.id.split(':')[0]] ?? ref.id.split(':')[0]} ·{' '}
                          {isLocal(ref)
                            ? t('projectTeam.localOnly', 'Project only')
                            : t('projectTeam.fromGlobal', 'Global snapshot')}
                        </span>
                      </span>
                    </Button>
                  ))}
                </div>
                <div className="max-h-[42vh] space-y-3 overflow-y-auto p-4 scrollbar-sleek">
                  <p className="break-words font-medium">{current.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {current.version} · {current.updated.slice(0, 10)}
                  </p>
                  {current.truncated && (
                    <p className="text-xs text-muted-foreground">
                      {t('projectTeam.partial', 'Only the first 12,000 characters will be saved.')}
                    </p>
                  )}
                  <p className="whitespace-pre-wrap break-words text-sm">{current.text}</p>
                </div>
              </div>
            )}
            {data && (
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  {items.length}/16 · {used}/32000
                </span>
                <Memory target={target} onSaved={retry} />
              </div>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          {draft ? (
            <>
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  edit(undefined)
                  fail('')
                }}
              >
                {t('projectTeam.discardLocal', 'Discard')}
              </Button>
              <Button
                disabled={busy || !draft.name.trim() || !draft.text.trim()}
                onClick={() => void save(draft)}
              >
                {t('projectTeam.saveLocal', 'Save to project')}
              </Button>
            </>
          ) : (
            current && (
              <>
                {isLocal(current) ? (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      ask(false)
                      edit({
                        id: current.id,
                        kind: current.id.split(':')[0],
                        name: current.name,
                        text: current.text
                      })
                    }}
                  >
                    {t('projectTeam.editLocal', 'Edit')}
                  </Button>
                ) : (
                  desktop && (
                    <Button variant="outline" disabled={busy} onClick={() => browse(current.id)}>
                      {t('projectTeam.checkVersion', 'Check for updates')}
                    </Button>
                  )
                )}
                {confirm && (
                  <Button variant="ghost" disabled={busy} onClick={() => ask(false)}>
                    {t('projectTeam.discardLocal', 'Discard')}
                  </Button>
                )}
                <Button
                  variant={confirm ? 'destructive' : 'outline'}
                  disabled={busy}
                  onClick={() => (confirm ? void save() : ask(true))}
                >
                  {confirm
                    ? t('projectTeam.confirmRemove', 'Confirm removal')
                    : isLocal(current)
                      ? t('projectTeam.deleteLocal', 'Delete resource')
                      : t('projectTeam.unbind', 'Unbind')}
                </Button>
              </>
            )
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
