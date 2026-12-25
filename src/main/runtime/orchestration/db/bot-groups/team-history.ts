import type { BotGroup, BotGroupMessage } from '../../../../../shared/bots/bot-group'
import type { TeamEvent, AuditPage } from '../../../../../shared/bots/team-audit'
import type { OrchestrationDbConnection as Conn } from '../orchestration-db'

export function ensureTeamHistory(conn: Conn) {
  conn.db.exec(`CREATE TABLE IF NOT EXISTS project_team_events (
 seq INTEGER PRIMARY KEY AUTOINCREMENT, room TEXT NOT NULL, fact TEXT NOT NULL,
 payload TEXT NOT NULL, UNIQUE(room,fact));
 CREATE INDEX IF NOT EXISTS project_team_history ON project_team_events(room,seq);
 CREATE TRIGGER IF NOT EXISTS project_team_delete AFTER DELETE ON bot_groups BEGIN
 DELETE FROM project_team_events WHERE room=OLD.id;
 END;`)
}
function append(conn: Conn, fact: string, event: TeamEvent) {
  conn.db
    .prepare('INSERT OR IGNORE INTO project_team_events(room,fact,payload) VALUES(?,?,?)')
    .run(event.groupId, fact, JSON.stringify(event))
}
export function recordTeamChange(conn: Conn, next: BotGroup, prev?: BotGroup) {
  if (!next.teamWorkspace) {
    return
  }
  const base = {
    groupId: next.id,
    room: next.name,
    workspace: next.teamWorkspace.id,
    at: Date.now()
  }
  const before = prev?.team
  const after = next.team
  if (
    JSON.stringify(before?.seats) !== JSON.stringify(after?.seats) ||
    before?.mode !== after?.mode
  ) {
    append(conn, `config:${next.revision}`, { ...base, kind: 'configure', title: after?.mode })
  }
  const previous = new Map(before?.tasks?.map((t) => [t.id, t]))
  for (const t of after?.tasks ?? []) {
    const old = previous.get(t.id)
    previous.delete(t.id)
    if (
      old?.status === t.status &&
      !!old.paused === !!t.paused &&
      !!old.superseded === !!t.superseded
    ) {
      continue
    }
    const member = next.members.find((m) => m.botId === t.botId)
    append(conn, `task:${next.revision}:${t.id}`, {
      ...base,
      round: t.round,
      replaces: t.replaces,
      workflowVersion: t.workflowVersion,
      workflowName: t.workflowName,
      superseded: t.superseded,
      paused: t.paused,
      checkpoint: t.checkpoint,
      feedback: t.feedback,
      kind: old?.status === 'verify' && t.status === 'done' ? 'accepted' : t.status,
      run: t.workflowRunId,
      threadId: t.threadId,
      task: t.id,
      key: t.auditId ?? `legacy-${t.id}`,
      title: t.title,
      dependsOn: t.dependsOn,
      attempt: t.attempt ?? (t.status === 'draft' ? 0 : 1),
      botId: t.botId,
      session: member?.sessionId,
      message: t.messageId,
      result: t.result
    })
  }
  if (previous.size) {
    append(conn, `clear:${next.revision}`, { ...base, kind: 'clear' })
  }
}
export function recordPosts(conn: Conn, msg: Omit<BotGroupMessage, 'sequence'>, end: boolean) {
  const row = conn.db.prepare('SELECT record FROM bot_groups WHERE id=?').get(msg.groupId)
  if (!row) {
    return
  }
  const g = JSON.parse(String(row.record)) as BotGroup
  if (!g.teamWorkspace) {
    return
  }
  const task = g.team?.tasks?.find((t) => t.id === msg.teamTaskId)
  const from =
    msg.answeredBy ?? msg.requester ?? (msg.author.kind === 'bot' ? msg.author : undefined)
  const sender = { senderId: from?.id, senderName: from?.name }
  for (const ask of msg.remoteAsks ?? []) {
    const operation = `remote:${ask.requestId}`
    const base = {
      ...sender,
      link: 'remote' as const,
      groupId: g.id,
      room: g.name,
      workspace: g.teamWorkspace.id,
      message: msg.id,
      threadId: msg.threadId,
      operation,
      agent: ask.agent,
      bot: `${ask.name} · ${ask.computer}`,
      botId: `remote:${ask.environmentId}:${ask.botId}`
    }
    append(conn, `dispatch:${operation}`, { ...base, at: msg.createdAt, kind: 'dispatch' })
    if (ask.reply || ask.stopped || ask.state === 'failed') {
      append(conn, `reply:${operation}`, {
        ...base,
        at: Date.now(),
        kind: 'reply',
        result: ask.reply?.kind ?? (ask.stopped ? 'cancelled' : 'failed')
      })
    }
  }
  for (const turn of msg.turns) {
    if (end && turn.reply === undefined && !turn.error && !turn.outcome && !turn.revoked) {
      continue
    }
    const kind = end ? 'reply' : 'dispatch'
    append(conn, `${kind}:${turn.operationId}`, {
      kind,
      ...sender,
      link: msg.answeredBy
        ? 'answer'
        : msg.requester
          ? msg.requester.told
            ? 'tell'
            : 'ask'
          : msg.mentioned
            ? 'mention'
            : 'post',
      round: task?.round,
      workflowName: task?.workflowName,
      workflowVersion: task?.workflowVersion,
      at: end ? Date.now() : msg.createdAt,
      workspace: g.teamWorkspace.id,
      groupId: g.id,
      room: g.name,
      message: msg.id,
      threadId: msg.threadId,
      operation: turn.operationId,
      session: turn.sessionId,
      agent: turn.agent,
      model: turn.auditModel,
      bot: turn.botName,
      botId: turn.botId,
      task: msg.teamTaskId,
      key: task?.auditId ?? (msg.teamTaskId ? `legacy-${msg.teamTaskId}` : undefined),
      attempt: task ? (task.attempt ?? 1) : undefined,
      title: task?.title,
      run: task?.workflowRunId,
      result: end
        ? turn.revoked
          ? 'cancelled'
          : (turn.outcome ?? (turn.error ? 'failed' : 'replied'))
        : undefined
    })
  }
}
export function readTeamHistory(
  this: Conn,
  room?: string,
  before = Number.MAX_SAFE_INTEGER
): AuditPage {
  const rows = this.db
    .prepare(
      `SELECT seq,payload FROM project_team_events WHERE seq < ?${
        room ? ' AND room = ?' : ''
      } ORDER BY seq DESC LIMIT 201`
    )
    .all(before, ...(room ? [room] : []))
  const events = rows.slice(0, 200).map((row) => JSON.parse(String(row.payload)) as TeamEvent)
  return { events, before: rows.length > 200 ? Number(rows[199].seq) : undefined }
}

export function readTeamOpen(this: Conn): TeamEvent[] {
  const rows = this.db
    .prepare(
      "SELECT d.payload FROM project_team_events d WHERE d.fact GLOB 'dispatch:*' AND NOT EXISTS (SELECT 1 FROM project_team_events r WHERE r.room=d.room AND r.fact='reply:'||substr(d.fact,10)) ORDER BY d.seq DESC"
    )
    .all()
  return rows.map((row) => JSON.parse(String(row.payload)) as TeamEvent)
}
