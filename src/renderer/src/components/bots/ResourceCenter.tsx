import { useEffect, useState } from 'react'
import { Check, RefreshCw, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ProjectResourceLayout } from './ProjectResourceLayout'
import { useTranslate } from '@/i18n/use-translate'
import { readProjectBindings } from './read-project-bindings'
import { callBotRpc } from '@/lib/bot-hosts'
import type {
  LibraryItem,
  ProjectBindings,
  ResourceReference
} from '../../../../shared/bots/project-resources'
import { botErrorText } from './bot-presentation'
import { openResourceCenter } from '@/components/app-rail/open-resource-center'
import type { TeamTarget } from './ProjectTeamMenu'

const rpc = 'bots.project.resources'
const desktop = { hostId: 'local' } as const
export default function ResourceCenter({
  target,
  initialId = '',
  initialBindings,
  onClose
}: {
  target: TeamTarget
  initialId?: string
  initialBindings?: ProjectBindings
  onClose: (boundId?: string) => void
}) {
  const t = useTranslate()
  const [items, setItems] = useState<LibraryItem[]>([])
  const [bindings, setBindings] = useState<ProjectBindings | undefined>(initialBindings)
  const [loading, setLoading] = useState(true)
  const [offline, setOffline] = useState(false)
  const [error, setError] = useState('')
  const [query, search] = useState('')
  const [kind, filter] = useState('all')
  const [selected, select] = useState(initialId)
  const [preview, show] = useState<ResourceReference>()
  const [busy, setBusy] = useState(false)
  const [reload, refresh] = useState(0)
  const links = bindings?.resources.filter((ref) => !ref.id.includes(':project-local-')) ?? []
  const names: Record<string, string> = {
    all: t('projectTeam.allResources', 'All resources'),
    bound: t('projectTeam.bound', 'Bound'),
    skill: 'Skill',
    workflow: 'Workflow',
    knowledge: t('projectTeam.knowledge', 'Knowledge'),
    resource: t('projectTeam.material', 'References'),
    agent: 'Agent',
    prompt: 'Prompt'
  }
  useEffect(() => {
    let live = true
    const request = new AbortController()
    void callBotRpc<{ items: LibraryItem[] }>(desktop, rpc, { action: 'library' })
      .then((data) => {
        if (live) {
          setOffline(false)
          setItems(data.items)
        }
      })
      .catch(() => {
        if (live) {
          setOffline(true)
          setItems([])
        }
      })
      .finally(() => {
        if (live) {
          setLoading(false)
        }
      })
    if (target && (!initialBindings || reload > 0)) {
      setBindings(undefined)
      void readProjectBindings(target, request.signal)
        .then((value) => {
          if (live) {
            setBindings(value)
          }
        })
        .catch((e: unknown) => {
          if (live) {
            setError(botErrorText(e))
          }
        })
    }
    return () => {
      live = false
      request.abort()
    }
  }, [target, initialBindings, reload])
  const all = [
    ...items,
    ...links
      .filter((ref) => !items.some((item) => item.id === ref.id))
      .map((ref) => ({
        ...ref,
        kind: ref.id.split(':')[0],
        description: '',
        tags: [],
        category: '',
        files: 0
      }))
  ]
  const rows = all.filter(
    (entry) =>
      (kind === 'all' ||
        kind === entry.kind ||
        (kind === 'bound' && links.some((r) => r.id === entry.id))) &&
      [entry.name, entry.description, entry.kind, entry.category, ...entry.tags]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase())
  )
  const current = rows.find((x) => x.id === selected) ?? rows[0]
  const id = current?.id
  const pinned = links.find((x) => x.id === id)
  const online = items.some((x) => x.id === id)
  const [latest, setLatest] = useState(false)
  const [previewError, setPreviewError] = useState('')
  useEffect(() => {
    let live = true
    if (id && online && (!pinned || latest)) {
      void callBotRpc<ResourceReference>(desktop, rpc, { action: 'preview', id })
        .then((value) => {
          if (live) {
            show(value)
            setPreviewError('')
          }
        })
        .catch((e: unknown) => {
          if (live) {
            setPreviewError(botErrorText(e))
          }
        })
    }
    return () => {
      live = false
    }
  }, [id, online, pinned, latest, reload])
  const shown = pinned && !latest ? pinned : preview?.id === id ? preview : undefined
  function reset() {
    setLatest(false)
    setPreviewError('')
  }
  async function save(remove: boolean) {
    if (!target || !bindings || !id || busy) {
      return
    }
    const resources = bindings.resources.filter((item) => item.id !== id)
    if (!remove && shown) {
      resources.push(shown)
    }
    setBusy(true)
    try {
      const next = await callBotRpc<ProjectBindings>(target, rpc, {
        action: 'save',
        workspaceId: target.id,
        revision: bindings.revision,
        resources
      })
      setBindings(next)
      onClose(remove ? undefined : id)
      reset()
      setError('')
    } catch (e) {
      setError(botErrorText(e))
    } finally {
      setBusy(false)
    }
  }
  const changed =
    pinned && online && (pinned.updated !== current.updated || pinned.version !== current.version)
  return (
    <ProjectResourceLayout
      title={t('projectTeam.globalCatalog', 'Global library')}
      target={target}
      busy={busy}
      onBack={() => onClose()}
      error={error}
      actions={
        <>
          {' '}
          <Button
            size="sm"
            variant="outline"
            disabled={busy || loading}
            onClick={() => {
              setLoading(true)
              show(undefined)
              setError('')
              reset()
              refresh((x) => x + 1)
            }}
          >
            <RefreshCw className="size-3.5" />
            {t('projectTeam.reload', 'Refresh')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => openResourceCenter(true)}
          >
            {t('projectTeam.graph', 'Resource graph')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => openResourceCenter(false)}
          >
            {t('projectTeam.openManager', 'Manage resources')}
          </Button>
        </>
      }
      sidebar={
        <>
          <div className="space-y-2 border-b p-3">
            <div className="flex items-center gap-2">
              {' '}
              <Search className="size-4 text-muted-foreground" />
              <Input
                aria-label={t('projectTeam.searchLibrary', 'Search names, descriptions and tags')}
                value={query}
                onChange={(e) => {
                  search(e.target.value)
                  reset()
                }}
                placeholder={t('projectTeam.searchLibrary', 'Search names, descriptions and tags')}
                disabled={busy}
              />
            </div>
            {offline && (
              <p className="text-xs text-muted-foreground">
                {t(
                  'projectTeam.offline',
                  'All-in-One is unavailable on this desktop. Saved project snapshots are still available.'
                )}
              </p>
            )}
            <div className="flex flex-wrap gap-1">
              {Object.entries(names)
                .filter(
                  ([key]) =>
                    key === 'all' || (key === 'bound' && target) || all.some((i) => i.kind === key)
                )
                .map(([key, label]) => (
                  <Button
                    size="xs"
                    variant={key === kind ? 'secondary' : 'ghost'}
                    key={key}
                    aria-pressed={key === kind}
                    disabled={busy}
                    onClick={() => {
                      filter(key)
                      reset()
                    }}
                  >
                    {label}{' '}
                    {key === 'all'
                      ? all.length
                      : key === 'bound'
                        ? links.length
                        : all.filter((x) => x.kind === key).length}
                  </Button>
                ))}
            </div>
          </div>
          <div className="flex-1 p-2">
            {' '}
            {rows.map((item) => (
              <Button
                key={item.id}
                aria-pressed={id === item.id}
                variant={item.id === id ? 'secondary' : 'ghost'}
                disabled={busy}
                className="h-auto w-full justify-start text-left"
                onClick={() => {
                  reset()
                  select(item.id)
                }}
              >
                <span className="min-w-0 flex-1 py-1">
                  <span className="block truncate text-sm">{item.name}</span>
                  <span className="block truncate text-xs font-normal text-muted-foreground">
                    {names[item.kind]} · {item.category} {item.version}
                  </span>
                </span>
                {links.some((l) => l.id === item.id) && <Check className="size-4" />}
              </Button>
            ))}
            {!rows.length && (
              <p className="p-4 text-sm text-muted-foreground">
                {loading
                  ? t('projectTeam.loadingLibrary', 'Loading…')
                  : t('projectTeam.noMatches', 'No matching resources')}
              </p>
            )}
          </div>
        </>
      }
      footer={
        <>
          {' '}
          {target && (
            <p className="min-w-0 flex-[1_1_20rem] text-xs text-muted-foreground">
              {t(
                'projectTeam.bindHelp',
                'Binding copies the preview text to this project’s host. All its teams share the snapshot. No attachments are copied or workflows started.'
              )}{' '}
              {bindings?.resources.length ?? 0}/16 ·{' '}
              {bindings?.resources.reduce((n, x) => n + x.text.length, 0) ?? 0}/32000
            </p>
          )}
          <div className="flex flex-wrap gap-2 text-foreground">
            {' '}
            {target && pinned && (
              <Button variant="outline" disabled={busy} onClick={() => void save(true)}>
                {t('projectTeam.unbind', 'Unbind')}
              </Button>
            )}
            {target && (!pinned || latest) && (
              <Button
                disabled={busy || !bindings || !shown || loading || !online}
                onClick={() => void save(false)}
              >
                {latest
                  ? t('projectTeam.replace', 'Update snapshot')
                  : t('projectTeam.bind', 'Bind to project')}
              </Button>
            )}
          </div>
        </>
      }
    >
      <article key={id} className="mx-auto w-full max-w-4xl space-y-3">
        {' '}
        {current && (
          <>
            <div className="break-words text-lg font-semibold">{current.name}</div>
            <div className="text-xs text-muted-foreground">
              {names[current.kind]} · {shown?.version} {shown?.updated?.slice(0, 10)}{' '}
              {pinned && !latest && t('projectTeam.snapshot', 'Saved snapshot')}
            </div>
            {changed && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  show(undefined)
                  setLatest(!latest)
                }}
              >
                {latest
                  ? t('projectTeam.snapshot', 'Saved snapshot')
                  : t('projectTeam.showUpdate', 'Preview newer version')}
              </Button>
            )}
            {previewError && (
              <p role="alert" className="text-sm text-destructive">
                {previewError}
              </p>
            )}
            {shown?.truncated && (
              <p className="text-xs text-muted-foreground">
                {t('projectTeam.partial', 'Only the first 12,000 characters will be saved.')}
              </p>
            )}
            <div className="whitespace-pre-wrap break-words border-t pt-4 text-sm leading-relaxed">
              {shown?.text ?? current.description}
            </div>
          </>
        )}
      </article>
    </ProjectResourceLayout>
  )
}
