import { rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { afterEach, expect, it, vi } from 'vitest'
import {
  parseAgentStateRuleFiles,
  RAW_BUNDLED_AGENT_STATE_RULE_FILES
} from '../../../agent-state-rules/agent-state-rules-catalog'
import { evaluateAgentStateRules } from '../../../agent-state-rules/agent-state-rules-engine'
import {
  createBoundRun,
  createDatabase,
  createRuntime,
  insertDirectRunMessage,
  pointerCount,
  PTY_ID,
  temporaryDirectories,
  TERMINAL_HANDLE
} from './orchestration-mailbox-notification-test-harness'

vi.mock('electron', () => ({
  app: { getPath: vi.fn(() => tmpdir()), isPackaged: false },
  BrowserWindow: { fromId: vi.fn(() => null) },
  ipcMain: { on: vi.fn(), removeListener: vi.fn() },
  webContents: { fromId: vi.fn(() => null) }
}))

afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.restoreAllMocks()
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

async function createBannerRuntime(prefix: string, foregroundProcess = 'agy') {
  const db = createDatabase(prefix)
  const harness = await createRuntime(db, {
    launchAgent: 'antigravity',
    foregroundProcess,
    size: { cols: 100, rows: 24 }
  })
  await harness.runtime.listTerminals()
  return { db, ...harness }
}

it('delivers queued mail to a statusless agy terminal with running background tasks and a replacing custom statusLine', async () => {
  vi.useFakeTimers()
  const db = createDatabase('orca-agy-mail-bg-custom-status-')
  const { runtime, write } = await createRuntime(db, {
    launchAgent: 'antigravity',
    foregroundProcess: 'agy',
    size: { cols: 120, rows: 40 }
  })
  try {
    await runtime.listTerminals()
    const rule = '─'.repeat(60)
    const screen = [
      'All done.',
      rule,
      '>',
      rule,
      '  ● [16:54:58] uv run seedv web --port 8088 running',
      '  ● [16:54:58] pnpm --dir web/ui dev --port 5173 running',
      rule,
      'Neon · High | ctx: 120K/512K',
      'quota: 20% left | resets: 1h 9m'
    ].join('\r\n')
    runtime.onPtyData(PTY_ID, `\x1b[H\x1b[2J\x1b]0;Terminal 2\x07\x1b[12;1H${screen}\x1b[14;2H`, 1)
    await runtime.serializeMainTerminalBuffer(PTY_ID)
    await vi.advanceTimersByTimeAsync(4_000)

    const run = createBoundRun(db, 'Background tasks + custom statusLine agy')
    const message = insertDirectRunMessage(db, run.id, 'Worker done with background daemons')
    runtime.deliverPendingMessagesForHandle(TERMINAL_HANDLE)
    await vi.advanceTimersByTimeAsync(10_000)

    expect(db.getMessageById(message.id)?.delivered_at).toEqual(expect.any(String))
    expect(pointerCount(write)).toBe(1)
    expect(runtime.readTerminalMailHold(`run:${run.id}`)).toBeNull()
  } finally {
    db.close()
  }
})

it.each([
  { above: ['┃ esc to dismiss', '╰──────────────╯'], delivered: 0 },
  { above: ['╭──────╮', '│ done │', '╰──────╯'], delivered: 1 }
])(
  'holds statusless agy mail under a bordered dismiss card but not under a drawn box: $above',
  async ({ above, delivered }) => {
    vi.useFakeTimers()
    const { db, runtime, write } = await createBannerRuntime('orca-agy-mail-bordered-card-')
    try {
      const rule = '─'.repeat(60)
      const screen = [
        ...above,
        rule,
        '>',
        rule,
        '  ● [16:54:58] uv run seedv web --port 8088 running',
        rule,
        'Neon · High | ctx: 120K/512K'
      ]
      const promptRow = 10 + above.length + 1
      runtime.onPtyData(
        PTY_ID,
        `\x1b[H\x1b[2J\x1b]0;Terminal 2\x07\x1b[10;1H${screen.join('\r\n')}\x1b[${promptRow};2H`,
        1
      )
      await runtime.serializeMainTerminalBuffer(PTY_ID)
      await vi.advanceTimersByTimeAsync(4_000)
      const run = createBoundRun(db, 'Row above an idle agy composer')
      insertDirectRunMessage(db, run.id, 'Queued for agy')
      runtime.deliverPendingMessagesForHandle(TERMINAL_HANDLE)
      await vi.advanceTimersByTimeAsync(10_000)

      expect(pointerCount(write)).toBe(delivered)
    } finally {
      db.close()
    }
  }
)

const RULE = '─'.repeat(80)
it('recognizes idle composer with background tasks and replacing custom statusLine while holding busy, draft, banner, picker, and built-in footers', () => {
  expect(() => parseAgentStateRuleFiles(RAW_BUNDLED_AGENT_STATE_RULE_FILES)).not.toThrow()

  const customStatus = ['repo · main · ctx 50%', 'quota: 20% left · resets in 1h']
  const tasks = [
    '  ● [16:54:58] uv run seedv web --port 8088 running',
    '  ● [16:54:58] pnpm --dir web/ui dev --port 5173 running',
    '  ● [17:23:14] uv run seedv web --port 8089 running',
    '  ● Agent(self: Worker A) · Gemini 3.5 Flash Lite  Run tests · 4s'
  ]
  const rule = (lines: readonly string[]) =>
    evaluateAgentStateRules('antigravity', { readScreenLines: () => lines })

  expect(
    rule(['All done.', RULE, '>', RULE, ...tasks.slice(0, 3), RULE, ...customStatus])
  ).toMatchObject({
    state: 'idle',
    strength: 'strong',
    requiresQuiet: true,
    ruleId: 'composer_ready_background_tasks_custom_status_line'
  })
  expect(
    rule([
      'All done.',
      RULE,
      '> Auto mode: edits & safe commands auto-approved (shift+tab to cycle)',
      RULE,
      tasks[0],
      RULE,
      'status row 1',
      'status row 2',
      'status row 3'
    ])
  ).toMatchObject({
    state: 'idle',
    strength: 'strong',
    requiresQuiet: true,
    ruleId: 'composer_ready_background_tasks_custom_status_line'
  })
  expect(
    rule(['All done.', RULE, '>', RULE, ...tasks, '  ↓ 2 more', RULE, ...customStatus])
  ).toMatchObject({
    state: 'idle',
    strength: 'strong',
    requiresQuiet: true,
    ruleId: 'composer_ready_background_tasks_overflow_custom_status_line'
  })
  expect(
    rule([
      'All done.',
      RULE,
      '>',
      RULE,
      '  ↑ 2 more',
      ...tasks.slice(0, 2),
      '  ↓ 1 more',
      RULE,
      customStatus[0]
    ])
  ).toMatchObject({
    state: 'idle',
    strength: 'strong',
    requiresQuiet: true,
    ruleId: 'composer_ready_background_tasks_overflow_custom_status_line'
  })

  const heldScreens: readonly (readonly string[])[] = [
    // Active turn spinner directly above composer.
    ['⣷ Running command...', RULE, '>', RULE, tasks[0], RULE, ...customStatus],
    ['⣷ Running command...', RULE, '>', RULE, ...tasks, '  ↓ 2 more', RULE, ...customStatus],
    // agy 1.4.11 puts a tip row between the spinner and the composer.
    ['⣯ Running command...', '└ Tip: Use /context', RULE, '>', RULE, tasks[0], RULE, 'repo'],
    // Announcement dismiss card directly above composer.
    ['┃ esc to dismiss', RULE, '>', RULE, tasks[0], RULE, ...customStatus],
    // Unsent draft in composer.
    ['All done.', RULE, '> fix the bug', RULE, tasks[0], RULE, ...customStatus],
    // Busy hint, picker footer, and built-in subagent/task footers must never pass as custom status rows.
    ['All done.', RULE, '>', RULE, tasks[0], RULE, 'esc to cancel', customStatus[0]],
    ['All done.', RULE, '>', RULE, tasks[0], RULE, '↑/↓ Navigate · enter Select'],
    ['All done.', RULE, '>', RULE, tasks[0], RULE, 'auto · Gemini 4 Neon · high · 1 subagent(s)'],
    ['All done.', RULE, '>', RULE, tasks[0], RULE, 'Gemini 3.8 Flash · low · 2 task(s) · /tasks'],
    // Overflow marker without any task row.
    ['All done.', RULE, '>', RULE, '  ↓ 4 more', RULE, customStatus[0]],
    // Too many custom status rows (>3) or missing status rows below the tray divider.
    ['All done.', RULE, '>', RULE, tasks[0], RULE, 'r1', 'r2', 'r3', 'r4'],
    ['All done.', RULE, '>', RULE, tasks[0], RULE]
  ]
  for (const screen of heldScreens) {
    expect(rule(screen), screen.join(' | ')).toMatchObject({
      state: 'hold',
      ruleId: 'composer_not_shown'
    })
  }
})
