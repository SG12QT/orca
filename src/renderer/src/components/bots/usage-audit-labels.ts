import { project, type Row } from './usage-audit-data'
export const number = (n?: number) => (n === undefined ? '—' : n.toLocaleString('zh-CN'))
export const when = (n: number) => new Date(n).toLocaleString('zh-CN', { hour12: false })
export const eventLabels: Record<string, string> = {
  configure: '调整分工',
  draft: '草稿',
  waiting: '排队',
  running: '开始执行',
  verify: '待验收',
  accepted: '人工通过',
  done: '已完成',
  cancelled: '已取消',
  failed: '失败',
  clear: '清空看板',
  dispatch: '发送',
  reply: '回复'
}
export const dimensions = [
  '主机',
  '项目',
  '团队',
  '工作流',
  '任务',
  '执行轮次',
  '成员',
  '会话轮次',
  '模型记录'
]
export function describe(r: Row, idx: number): [string, string] {
  const e = r.event,
    f = r.fact
  switch (idx) {
    case 0:
      return [r.host, r.host]
    case 1:
      return e
        ? [
            project(e.workspace),
            e.workspace.split('::')[1]?.split(/[\\/]/).pop() || project(e.workspace)
          ]
        : ['', '个人会话或未归属']
    case 2:
      return [e?.groupId ?? '', e?.room ?? '无团队关联']
    case 3:
      return [
        e?.run ?? '',
        e?.run ? `工作流 ${e.run.slice(0, 8)}` : e?.task ? '看板任务' : '普通会话'
      ]
    case 4:
      return [e?.key ?? '', e?.task ? `#${e.task} ${e.title}` : '自由讨论']
    case 5:
      return [String(e?.attempt ?? ''), e?.attempt ? `第 ${e.attempt} 次执行` : '非任务']
    case 6:
      return [
        e?.botId ?? f?.session ?? '',
        r.bot ?? `${f?.agent ?? '未知'} · ${f?.session.slice(-10)}`
      ]
    case 7:
      return [
        e?.operation ?? f?.turn ?? '',
        `${when(e?.at ?? r.at)} · ${(e?.operation ?? f?.turn ?? '').slice(-8)}`
      ]
    default:
      return [
        f?.id ?? 'missing',
        `${f?.level === 'request' ? '请求增量' : f ? '回合报告' : '用量未提供'} · ${when(r.at)}`
      ]
  }
}
