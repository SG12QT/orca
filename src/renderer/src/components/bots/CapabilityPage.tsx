import { RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ComposeCapability } from './ComposeCapability'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'
import { useBots } from '@/lib/bot-catalog'
import { callBotRpc } from '@/lib/bot-hosts'
import { getRepoIdFromWorktreeId } from '../../../../shared/worktree/id'
import {
  capabilityKey,
  type CapabilitiesView,
  type CapabilityBody,
  type CapabilityCommand
} from '../../../../shared/bots/project-capabilities'
import type { ResourceReference } from '../../../../shared/bots/project-resources'
import { botErrorText } from './bot-presentation'
import type { TeamTarget } from './ProjectTeamMenu'
import { ProjectResourceLayout } from './ProjectResourceLayout'
import { KnowledgeReview } from './KnowledgeReview'
import { ReleasePanel } from './ReleasePanel'

type Props = { target: TeamTarget; resources: ResourceReference[]; onBack: () => void }
export function CapabilityActions({
  busy,
  retry,
  open
}: {
  busy: boolean
  retry: () => void
  open: () => void
}) {
  const t = useTranslate()
  return (
    <>
      {' '}
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={t('projectTeam.reload', 'Refresh')}
        disabled={busy}
        onClick={retry}
      >
        <RefreshCw className="size-3.5" />
      </Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={open}>
        {t('projectTeam.capTitle', 'Knowledge and versions')}
      </Button>
    </>
  )
}
export default function CapabilityPage({ target, resources, onBack }: Props) {
  const t = useTranslate()
  const bots = useBots(true, 'roster').filter(
    (b) =>
      b.hostId === target.hostId &&
      b.teamRepoId === getRepoIdFromWorktreeId(target.id) &&
      b.teamParentId &&
      !b.shareViewer
  )
  const [pick, choose] = useState(target.sourceBotId)
  const bot = bots.find((b) => b.id === pick) ?? (!pick ? bots[0] : undefined)
  const [locked, setLocked] = useState(false)
  return (
    <ProjectResourceLayout
      title={t('projectTeam.capTitle', 'Knowledge and versions')}
      target={target}
      onBack={locked ? undefined : onBack}
      busy={locked}
      sidebar={
        <div className="space-y-1 p-3">
          <p className="px-2 py-1 text-xs font-medium text-muted-foreground">
            {t('projectTeam.capMembers', 'Project bots')}
          </p>
          {bots.map((b) => (
            <Button
              size="sm"
              key={b.id}
              className="w-full justify-start"
              variant={bot?.id === b.id ? 'secondary' : 'ghost'}
              disabled={locked}
              onClick={() => choose(b.id)}
            >
              <span className="truncate">{b.name}</span>
            </Button>
          ))}
        </div>
      }
    >
      {bot ? (
        <Workspace
          key={bot.id}
          target={target}
          botId={bot.id}
          name={bot.name}
          resources={resources}
          busy={locked}
          lock={setLocked}
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          {t('projectTeam.capEmpty', 'Derive a project bot from a global bot first.')}
        </p>
      )}
    </ProjectResourceLayout>
  )
}

const fresh: CapabilityBody = { kind: 'knowledge', title: '', content: '', source: '' }
function Workspace({
  target,
  botId,
  name,
  resources,
  busy,
  lock
}: Omit<Props, 'onBack'> & {
  botId: string
  name: string
  busy: boolean
  lock: (on: boolean) => void
}) {
  const t = useTranslate()
  const [data, set] = useState<CapabilitiesView>()
  const [error, fail] = useState('')
  const [tab, show] = useState<'compose' | 'queue' | 'versions'>('compose')
  const [draftId, select] = useState('')
  const [editing, replace] = useState<string>()
  const [form, edit] = useState(fresh)
  const [confirmed, confirm] = useState(false)

  const [refresh, reload] = useState(0)
  const { hostId, id } = target
  useEffect(() => {
    let live = true
    fail('')
    void callBotRpc<CapabilitiesView>({ hostId }, 'bots.project.resources', {
      action: 'capabilities',
      workspaceId: id,
      botId,
      command: { op: 'read' }
    })
      .then((v) => {
        if (live) {
          set(v)
        }
      })
      .catch((e: unknown) => {
        if (live) {
          fail(botErrorText(e))
        }
      })
    return () => {
      live = false
    }
  }, [hostId, id, botId, refresh])
  const drafts = data?.drafts ?? []
  const selected = drafts.find((d) => d.id === draftId) ?? drafts[0]
  const prior = data?.global
    .at(-1)
    ?.items.find((item) => selected && capabilityKey(item) === capabilityKey(selected))
  const kinds = {
    knowledge: t('projectTeam.capKnowledge', 'Knowledge'),
    skill: 'Skill',
    workflow: 'Workflow',
    counterexample: '反例',
    duty: t('projectTeam.capDuty', 'Role guidance')
  }
  async function run(command: CapabilityCommand) {
    if (busy) {
      return
    }
    lock(true)
    fail('')
    confirm(false)
    try {
      const result = await callBotRpc<CapabilitiesView>({ hostId }, 'bots.project.resources', {
        action: 'capabilities',
        workspaceId: id,
        botId,
        command
      })
      set(result)
      if (command.op === 'draft') {
        edit(fresh)
        replace(undefined)
        select(result.drafts.at(-1)?.id ?? '')
        show('queue')
      } else if (command.op === 'approve' || command.op === 'reject') {
        select('')
        if (editing === command.id) {
          edit(fresh)
          replace(undefined)
        }
      }
      toast.success(
        command.op === 'draft'
          ? t('projectTeam.capSaved', 'Saved for review. Nothing was shared.')
          : t('projectTeam.capDone', 'Change saved')
      )
    } catch (e) {
      fail(botErrorText(e))
    } finally {
      lock(false)
    }
  }
  const tabs = {
    compose: t('projectTeam.capCompose', 'Distill experience'),
    queue: t('projectTeam.capQueue', 'Pending review'),
    versions: t('projectTeam.capVersions', 'Updates and rollback')
  }
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold">
            {name} · v{data?.member.at(-1)?.version ?? 0}
          </h2>
          {data && (
            <p className="mt-1 text-xs text-muted-foreground">
              {t('projectTeam.capParent', 'Global bot')} · {data.parentName} · v
              {data.global.at(-1)?.version}
            </p>
          )}
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => {
            confirm(false)
            set(undefined)
            reload((n) => n + 1)
          }}
        >
          {t('projectTeam.capRefresh', 'Refresh')}
        </Button>
      </div>
      <div className="flex flex-wrap gap-1 border-b pb-2">
        {(Object.keys(tabs) as (keyof typeof tabs)[]).map((k) => (
          <Button
            key={k}
            size="sm"
            variant={tab === k ? 'secondary' : 'ghost'}
            disabled={busy}
            onClick={() => {
              confirm(false)
              show(k)
              fail('')
            }}
          >
            {tabs[k]}
            {k === 'queue' ? ` ${drafts.length}` : ''}
          </Button>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {data && tab === 'compose' && (
        <ComposeCapability
          data={data}
          form={form}
          edit={edit}
          editing={editing}
          cancel={() => {
            edit(fresh)
            replace(undefined)
          }}
          resources={resources}
          busy={busy}
          run={run}
          kinds={kinds}
        />
      )}
      {data &&
        tab === 'queue' &&
        (selected ? (
          <div className="space-y-3" key={selected.id}>
            <Select
              value={selected.id}
              onValueChange={(v) => {
                select(v)
                confirm(false)
              }}
              disabled={busy}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {drafts.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {kinds[d.kind]} · {d.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {prior && (
              <div className="rounded-md border p-3">
                <p className="font-medium">
                  {t('projectTeam.capReplace', 'Replaces the current entry')}
                </p>
                <p className="whitespace-pre-wrap break-words">{prior.content}</p>
                <p className="text-muted-foreground">{prior.source}</p>
              </div>
            )}
            <article className="space-y-2 rounded-md border p-4">
              <h3 className="break-words font-semibold">
                {kinds[selected.kind]} · {selected.title}
              </h3>
              <p className="whitespace-pre-wrap break-words">{selected.content}</p>
              <p className="break-words text-xs text-muted-foreground">{selected.source}</p>
            </article>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => {
                  const { kind, title, content, source: evidence } = selected
                  edit({ kind, title, content, source: evidence })
                  replace(selected.id)
                  select(selected.id)
                  show('compose')
                  confirm(false)
                }}
              >
                {t('projectTeam.capEdit', 'Edit')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => void run({ op: 'reject', id: selected.id, revision: data.revision })}
              >
                {t('projectTeam.capReject', 'Reject and discard')}
              </Button>
            </div>
            <Label className="flex items-center gap-2">
              <Checkbox
                checked={confirmed}
                disabled={busy}
                onCheckedChange={(v) => confirm(v === true)}
              />
              {t(
                'projectTeam.capApprove',
                'I approve sharing this entry and its evidence with the global bot and future descendants'
              )}{' '}
              · {data.parentName}
            </Label>
            <Button
              disabled={!confirmed || busy}
              onClick={() =>
                void run({
                  op: 'approve',
                  revision: data.revision,
                  parentId: data.parentId,
                  id: selected.id,
                  reviewed: true
                })
              }
            >
              {t('projectTeam.capPublish', 'Confirm promotion to global bot')}
            </Button>
            <KnowledgeReview
              key={selected.id}
              text={selected.content}
              name={selected.title}
              evidence={selected.source}
            />
          </div>
        ) : (
          <p className="text-muted-foreground">{t('projectTeam.capNone', 'No pending drafts.')}</p>
        ))}
      {data && tab === 'versions' && (
        <ReleasePanel key={data.revision} data={data} run={run} busy={busy} />
      )}
    </div>
  )
}
