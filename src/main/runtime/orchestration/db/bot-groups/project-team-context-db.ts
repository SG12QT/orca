import { TeamContext } from '../../../../../shared/bots/project-team-context'
import type { OrchestrationDbConnection } from '../orchestration-db'

export function readTeamContext(
  this: OrchestrationDbConnection,
  repoId: string,
  botId: string
): TeamContext {
  const row = this.db
    .prepare('SELECT revision, record FROM project_team_context WHERE repo_id=? AND bot_id=?')
    .get(repoId, botId)
  if (!row) {
    return { revision: 0, memory: '', skills: [] }
  }
  const value = TeamContext.parse(JSON.parse(String(row.record)))
  if (value.revision !== Number(row.revision)) {
    throw new Error('项目记忆版本不一致')
  }
  return value
}

export function saveTeamContext(
  this: OrchestrationDbConnection,
  repoId: string,
  botId: string,
  input: TeamContext
): TeamContext {
  const value = TeamContext.parse({ ...input, revision: input.revision + 1 })
  const record = JSON.stringify(value)
  const result =
    input.revision === 0
      ? this.db
          .prepare(
            'INSERT OR IGNORE INTO project_team_context(repo_id,bot_id,revision,record) VALUES(?,?,?,?)'
          )
          .run(repoId, botId, value.revision, record)
      : this.db
          .prepare(
            'UPDATE project_team_context SET revision=?,record=? WHERE repo_id=? AND bot_id=? AND revision=?'
          )
          .run(value.revision, record, repoId, botId, input.revision)
  if (Number(result.changes) !== 1) {
    throw new Error('项目配置已被其他窗口更新，请重新打开并合并修改')
  }
  return value
}
