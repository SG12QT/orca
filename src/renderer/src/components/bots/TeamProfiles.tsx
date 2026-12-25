import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { useTranslate } from '@/i18n/use-translate'
import { createBot, refreshBotHost, useBotsEnabled } from '@/lib/bot-catalog'
import { callBotRpc, listBotHosts, type BotOnHost } from '@/lib/bot-hosts'
import { getDiskBaselineSignature } from '../../../../shared/file-write/disk-baseline-signature'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { toRuntimeWorktreeSelector } from '@/runtime/rpc/targets/runtime-worktree-selector'
import type { Bot } from '../../../../shared/bot-types'
import { useBotHostLabels } from './use-bot-host-label'
import profiles from './team-profiles.json'

type FileEntry = { path: string; content: string }
type Profile = (typeof profiles)[number]

async function install(host: BotOnHost, bot: Bot, skill: string, files: FileEntry[]) {
  const worktree = toRuntimeWorktreeSelector(folderWorkspaceKey(bot.folderWorkspaceId))
  const root = `skills/${skill}`
  const directories = new Set(['skills', root])
  for (const { path } of files) {
    if (path.includes('/')) {
      directories.add(`${root}/${path.split('/')[0]}`)
    }
  }
  for (const relativePath of directories) {
    try {
      await callBotRpc(host, 'files.createDir', {
        worktree,
        relativePath,
        expectedExecutionHostId: 'local'
      })
    } catch (e) {
      await callBotRpc(host, 'files.readDir', { worktree, relativePath, limit: 1 }).catch(() => {
        throw e
      })
    }
  }
  for (const { path, content } of files) {
    const relativePath = `${root}/${path}`
    const target = { worktree, relativePath }
    const diskPrecondition = {
      expectedSignature: getDiskBaselineSignature(content),
      allowMissing: true,
      requireLosslessUtf8: true
    }
    await callBotRpc(host, 'files.writeIfUnchanged', {
      ...target,
      content,
      diskPrecondition,
      expectedExecutionHostId: 'local'
    })
    const saved = await callBotRpc<{ content: string }>(host, 'files.read', target)
    if (saved.content !== content) {
      throw new Error(relativePath)
    }
  }
}
async function provision(
  host: BotOnHost,
  p: Profile,
  cache: Map<string, FileEntry[]>,
  conflict: string
) {
  const { name, agent, skills, model } = p
  if (agent !== 'codex' && agent !== 'antigravity' && agent !== 'opencode') {
    throw new Error(agent)
  }
  const purpose = `${p.role}，${p.purpose}`
  const { bots } = await callBotRpc<{ bots: Bot[] }>(host, 'bots.list', {})
  const aliases = new Set([
    name.toLowerCase(),
    p.legacyName.toLowerCase(),
    p.previousName.toLowerCase()
  ])
  const matches = bots.filter((b) => aliases.has(b.name.toLowerCase()))
  if (matches.length > 1) {
    throw new Error(conflict)
  }
  const bot =
    matches[0] ??
    (await createBot(host.hostId, {
      name,
      agent,
      forGroup: true,
      permissionMode: 'ask',
      launch: { model },
      seed: {
        purpose,
        does: `${p.does} 默认中文沟通，遵守项目规范，不跨项目泄露资料。未经明确许可，不执行 Git 写操作、发布或删除。`,
        watches: `按任务选择专属 Skill，包括 ${skills.join('、')}`,
        reports: '在原会话汇报结论、依据、适用条件和未验证事项。'
      }
    }))
  if (bot.projectId || bot.teamRepoId || bot.agent !== agent || bot.launch?.model !== model) {
    throw new Error(conflict)
  }
  const soul = await callBotRpc<{ content: string }>(host, 'files.read', {
    worktree: toRuntimeWorktreeSelector(folderWorkspaceKey(bot.folderWorkspaceId)),
    relativePath: 'SOUL.md'
  })
  if (!soul.content.includes(purpose)) {
    throw new Error(conflict)
  }
  for (const skill of skills) {
    const files = cache.get(skill)
    if (!files) {
      throw new Error(skill)
    }
    await install(host, bot, skill, files)
  }
}

type Props = { busy: boolean; setBusy: (value: boolean) => void }
export default function TeamProfiles({ busy, setBusy }: Props) {
  const t = useTranslate()
  const enabled = useBotsEnabled()
  const [hostId, choose] = useState<BotOnHost['hostId']>('local')
  const [hosts, update] = useState(() => listBotHosts())
  const ids = Array.from(new Set<BotOnHost['hostId']>(['local', ...hosts.map((h) => h.hostId)]))
  const labels = useBotHostLabels(ids)
  const label = (id: BotOnHost['hostId']) =>
    id === 'local' ? t('projectTeam.kitLocal', 'This computer') : (labels.get(id) ?? id)
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-5 scrollbar-sleek">
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold">
            {t('projectTeam.kitOpen', 'Configure R&D bots')}
          </h2>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => update(listBotHosts())}
          >
            {t('projectTeam.reload', 'Refresh')}
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          {ids.map((id) => (
            <Button
              size="sm"
              disabled={busy}
              key={id}
              aria-pressed={id === hostId}
              variant={id === hostId ? 'secondary' : 'ghost'}
              onClick={() => choose(id)}
            >
              {label(id)}
            </Button>
          ))}
        </div>
        {enabled && ids.includes(hostId) ? (
          <Profiles
            key={hostId}
            hostId={hostId}
            host={label(hostId)}
            busy={busy}
            setBusy={setBusy}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            {t('projectTeam.kitUnavailable', 'Enable Bots and select a connected host.')}
          </p>
        )}
      </div>
    </div>
  )
}
function Profiles({ hostId, host, busy, setBusy }: Props & BotOnHost & { host: string }) {
  const t = useTranslate()
  const [selected, setSelected] = useState(() => profiles.map((p) => p.name))
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const active = useRef(false)
  async function run() {
    if (active.current || busy) {
      return
    }
    active.current = true
    setBusy(true)
    setError('')
    const batch = profiles.filter((p) => selected.includes(p.name))
    try {
      const cache = new Map<string, FileEntry[]>()
      for (const name of new Set(batch.flatMap((p) => p.skills))) {
        setStatus(name)
        const files = await callBotRpc<FileEntry[]>({ hostId: 'local' }, 'bots.project.resources', {
          action: 'skillPackage',
          name
        })
        cache.set(name, files)
      }
      for (const [index, p] of batch.entries()) {
        setStatus(`${index + 1}/${batch.length} · ${p.name}`)
        await provision(
          { hostId },
          p,
          cache,
          t(
            'projectTeam.kitConflict',
            'Check the existing bot or modified skill file for {{name}}.',
            { name: p.name }
          )
        )
      }
      await refreshBotHost(hostId)
      setStatus(t('projectTeam.kitDone', 'Verified {{count}} bots', { count: batch.length }))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      active.current = false
      setBusy(false)
    }
  }
  return (
    <section className="space-y-2 rounded-md border p-3" data-team-profiles="">
      <p className="text-sm font-medium">
        {host} · {selected.length}/{profiles.length}
      </p>
      <p className="text-xs text-muted-foreground">
        {t(
          'projectTeam.kitHelp',
          'Creates global bots on this host and installs the selected library skills, including scripts. Existing profiles with a different model or purpose and modified files are left unchanged.'
        )}
      </p>
      {profiles.map((p) => (
        <label key={p.name} className="flex items-center gap-2 text-sm">
          <Checkbox
            disabled={busy}
            checked={selected.includes(p.name)}
            onCheckedChange={(on) =>
              setSelected((list) => (on ? [...list, p.name] : list.filter((n) => n !== p.name)))
            }
          />
          <span className="min-w-0 flex-1">
            {p.name} · {p.role}
            <span
              className="block truncate text-xs text-muted-foreground"
              title={p.skills.join(', ')}
            >
              {p.model} · {p.skills.length} Skill
            </span>
          </span>
        </label>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() =>
            setSelected(selected.length === profiles.length ? [] : profiles.map((p) => p.name))
          }
        >
          {selected.length === profiles.length
            ? t('projectTeam.kitClear', 'Clear selection')
            : t('projectTeam.kitAll', 'Select all')}
        </Button>
        <Button
          size="sm"
          data-team-apply=""
          disabled={busy || !selected.length}
          onClick={() => void run()}
        >
          {t('projectTeam.kitApply', 'Create and sync skills')} · {host}
        </Button>
      </div>
      {status && (
        <p role="status" className="text-xs text-muted-foreground">
          {status}
        </p>
      )}
      {error && (
        <p role="alert" className="break-all text-xs text-destructive">
          {error}
        </p>
      )}
    </section>
  )
}
