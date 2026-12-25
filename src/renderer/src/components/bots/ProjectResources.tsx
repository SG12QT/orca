import { useEffect, useState } from 'react'
import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import { BookOpen, Files, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ProjectResourceLayout } from './ProjectResourceLayout'
import { Editor, useProjectResourceDraft, type Draft } from './ProjectResourceEditor'
import CapabilityPage, { CapabilityActions } from './CapabilityPage'
import { KnowledgeReview } from './KnowledgeReview'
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
  const { draft, edit, revision } = useProjectResourceDraft(target, data?.revision)
  const [capabilities, showCapabilities] = useState(Boolean(target.sourceBotId))
  const [memory, showMemory] = useState(false)
  const room = useBotGroups(true).find(
    (g) =>
      g.hostId === target.hostId &&
      g.teamWorkspace &&
      getRepoIdFromWorktreeId(g.teamWorkspace.id) === getRepoIdFromWorktreeId(target.id)
  )
  const roster = useBots(!!room, 'roster')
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
        revision: revision ?? data.revision,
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
        onClose={(boundId) => {
          if (boundId) {
            select(boundId)
          }
          setData(undefined)
          browse(undefined)
        }}
      />
    )
  }
  const title = t('projectTeam.resources', 'Project resources')
  if (capabilities) {
    return (
      <CapabilityPage target={target} resources={items} onBack={() => showCapabilities(false)} />
    )
  }
  if (memory && room) {
    const bots = roster.filter(
      (bot) => bot.hostId === target.hostId && room.members.some((m) => m.botId === bot.id)
    )
    return (
      <ProjectResourceLayout title={title} target={target}>
        <ProjectContextDialog
          key={room.id}
          group={room}
          bots={bots}
          onBack={() => showMemory(false)}
          onSaved={() => {
            showMemory(false)
            retry()
          }}
        />
      </ProjectResourceLayout>
    )
  }
  return (
    <ProjectResourceLayout
      title={title}
      target={target}
      onBack={draft ? undefined : onClose}
      busy={busy}
      error={error}
      actions={
        (!draft || (!data && error)) && (
          <>
            <CapabilityActions busy={busy} retry={retry} open={() => showCapabilities(true)} />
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
          </>
        )
      }
      sidebar={
        current && (
          <>
            <div className="flex items-center justify-between px-4 py-3 text-xs font-medium text-muted-foreground">
              {t('projectTeam.scopeAll', 'Added to this project')}
              <span>{items.length}</span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2 scrollbar-sleek">
              {' '}
              {items.map((ref) => (
                <Button
                  key={ref.id}
                  disabled={busy || !!draft}
                  aria-pressed={ref.id === current.id}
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
          </>
        )
      }
      footer={
        data && (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <span className="tabular-nums">
                {items.length}/16 · {used}/32000
              </span>
              {room && !draft && (
                <Button variant="ghost" size="xs" disabled={busy} onClick={() => showMemory(true)}>
                  <BookOpen className="size-3.5" />
                  {t('projectTeam.context', 'Skills and memory')}
                </Button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-foreground">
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
                    disabled={!data || busy || !draft.name.trim() || !draft.text.trim()}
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
                        <Button
                          variant="outline"
                          disabled={busy}
                          onClick={() => browse(current.id)}
                        >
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
            </div>
          </>
        )
      }
    >
      {!data && !error && (
        <p role="status" className="m-auto text-sm text-muted-foreground">
          {t('projectTeam.loadingLibrary', 'Loading…')}
        </p>
      )}
      {draft ? (
        <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4">
          <Editor draft={draft} edit={edit} busy={busy} types={types} />
        </div>
      ) : (
        <>
          {data && !current && (
            <div
              data-project-empty=""
              className="flex flex-col items-center m-auto max-w-md gap-2 px-6 py-12 text-center"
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
            <article key={current.id} className="mx-auto w-full max-w-4xl space-y-3">
              {' '}
              <p className="break-words text-lg font-semibold">{current.name}</p>
              <p className="text-xs text-muted-foreground">
                {current.version} · {current.updated.slice(0, 10)}
              </p>
              {current.truncated && (
                <p className="text-xs text-muted-foreground">
                  {t('projectTeam.partial', 'Only the first 12,000 characters will be saved.')}
                </p>
              )}
              <p className="whitespace-pre-wrap break-words border-t pt-4 text-sm leading-relaxed">
                {current.text}
              </p>
              {current.id.includes(':project-local-') && current.id.startsWith('knowledge:') && (
                <KnowledgeReview
                  key={current.id + current.updated}
                  name={current.name}
                  text={current.text}
                />
              )}
            </article>
          )}
        </>
      )}
    </ProjectResourceLayout>
  )
}
