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
    if (old?.status === t.status) {
      continue
    }
    const member = next.members.find((m) => m.botId === t.botId)
    append(conn, `task:${next.revision}:${t.id}`, {
      ...base,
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
  for (const turn of msg.turns) {
    if (end && turn.reply === undefined && !turn.error && !turn.outcome && !turn.revoked) {
      continue
    }
    const kind = end ? 'reply' : 'dispatch'
    append(conn, `${kind}:${turn.operationId}`, {
      kind,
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
