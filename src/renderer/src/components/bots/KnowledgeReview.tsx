import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import { callBotRpc } from '@/lib/bot-hosts'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import { botErrorText } from './bot-presentation'

export function KnowledgeReview({
  text,
  name = '',
  evidence = ''
}: {
  text: string
  name?: string
  evidence?: string
}) {
  const t = useTranslate()
  const [opened, open] = useState(false)
  const [title, rename] = useState('')
  const [content, edit] = useState('')
  const [source, cite] = useState('')
  const [approved, approve] = useState(false)
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [done, finish] = useState(false)
  if (isPairedWebClientWindow() || !text.trim()) {
    return null
  }
  if (done) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {t('projectTeam.returnDone', 'Published to Resource Center · Knowledge')}
      </p>
    )
  }
  if (!opened) {
    return (
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          rename(name.slice(0, 200))
          edit(text.replace(/\n?TEAM_DONE\s*$/u, '').trim())
          cite(evidence)
          approve(false)
          fail('')
          open(true)
        }}
      >
        {t('projectTeam.returnOpen', 'Review for global library')}
      </Button>
    )
  }
  async function publish() {
    if (busy || !approved) {
      return
    }
    wait(true)
    fail('')
    try {
      const reply = await callBotRpc<{ id: string }>(
        { hostId: 'local' },
        'bots.project.resources',
        {
          action: 'publishKnowledge',
          title: title.trim(),
          content: content.trim(),
          source: source.trim(),
          reviewed: true
        }
      )
      if (!reply.id?.startsWith('knowledge:')) {
        throw new Error('All-in-One')
      }
      finish(true)
    } catch (e) {
      fail(botErrorText(e))
    } finally {
      wait(false)
    }
  }
  const titleLabel = t('projectTeam.returnTitle', 'Knowledge title')
  const sourceLabel = t('projectTeam.returnSource', 'Source or validation evidence')
  return (
    <section className="space-y-2 rounded-md border p-3 text-sm text-foreground">
      <p className="font-medium">{t('projectTeam.returnOpen', 'Review for global library')}</p>
      <p className="text-xs text-muted-foreground">
        {t(
          'projectTeam.returnHint',
          'Only the three fields below will be published. Remove private details and check for duplicates. The original stays in this project.'
        )}
      </p>
      <Input
        aria-label={titleLabel}
        placeholder={titleLabel}
        maxLength={200}
        disabled={busy}
        value={title}
        onChange={(e) => {
          rename(e.target.value)
          approve(false)
        }}
      />
      <Textarea
        rows={6}
        aria-label={t('projectTeam.returnText', 'Reusable knowledge')}
        maxLength={12000}
        disabled={busy}
        value={content}
        onChange={(e) => {
          edit(e.target.value)
          approve(false)
        }}
      />
      <Input
        aria-label={sourceLabel}
        placeholder={sourceLabel}
        disabled={busy}
        value={source}
        maxLength={500}
        onChange={(e) => {
          cite(e.target.value)
          approve(false)
        }}
      />
      <label className="flex items-center gap-2">
        <Checkbox
          disabled={busy}
          checked={approved}
          onCheckedChange={(on) => approve(on === true)}
        />
        {t(
          'projectTeam.returnConfirm',
          'I reviewed the evidence and approve sharing across projects.'
        )}
      </label>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => open(false)}>
          {t('projectTeam.returnCancel', 'Cancel')}
        </Button>
        <Button
          size="sm"
          disabled={busy || !approved || !title.trim() || !content.trim() || !source.trim()}
          onClick={() => void publish()}
        >
          {t('projectTeam.returnPublish', 'Publish to Resource Center')}
        </Button>
      </div>
    </section>
  )
}
