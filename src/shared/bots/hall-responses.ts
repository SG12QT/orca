import { ZodError } from 'zod'
import type { TeamTask } from './project-team'
import { add, event, rank, type State } from './hall-state'
import { ellipsizeCodeUnits } from '../text/surrogate-safe-text-slice'

export function readReport(text: string): unknown {
  const start = text.indexOf('{'),
    end = text.lastIndexOf('}')
  if (start === -1 || end < start || text.slice(0, start).trimEnd().endsWith('[')) {
    throw new SyntaxError('需要单个 JSON 对象')
  }
  const data: unknown = JSON.parse(text.slice(start, end + 1))
  if (
    data &&
    typeof data === 'object' &&
    'score' in data &&
    typeof data.score === 'string' &&
    /^\d{1,3}$/u.test(data.score.trim())
  ) {
    data.score = Number(data.score)
  }
  return data
}
export function reportText(t: TeamTask, raw: string) {
  const body = raw.replace(/\s*TEAM_DONE\s*$/u, '').trim()
  if (t.hallStep?.kind === 'job') {
    return body
  }
  const data = readReport(body)
  if (data && typeof data === 'object' && 'message' in data && typeof data.message === 'string') {
    return data.message.trim()
  }
  throw new Error('缺少回复正文')
}
export function summarize(t: TeamTask, text: string) {
  t.hallStep!.long = text.length > 1600
  t.result = text.length > 1600 ? ellipsizeCodeUnits(text, 1599) : text
}
export function convene(s: State) {
  const h = s.hall
  if (h.phase !== 'bidding') {
    return
  }
  const bids = s.tasks.filter((t) => t.hallStep?.kind === 'bid' && !t.superseded)
  if (!bids.every((t) => t.status === 'done' || t.hallStep?.omitted)) {
    return
  }
  const valid = bids.filter((t) => t.status === 'done' && t.hallStep?.score !== undefined)
  if (!valid.length) {
    for (const t of bids) {
      t.hallStep!.omitted = false
    }
    event(s, '调度', '尚无有效评估，请检查原始消息后重试。')
    return
  }
  const value = (t: TeamTask) =>
    rank(
      h.teams.find((x) => x.id === t.hallStep!.unitId)!,
      t.hallStep!.score!
    )
  h.primary = valid.sort((a, b) => value(b) - value(a))[0].hallStep!.unitId
  const primary = h.teams.find((x) => x.id === h.primary)!
  h.phase = 'meeting'
  event(s, '负责人会议', `综合适配、负载与历史表现，由${primary.name}牵头`)
  add(
    s,
    primary,
    'conference',
    '主持联合会议',
    valid.map((x) => x.id)
  )
}
export function retryStep(t: TeamTask) {
  t.status = 'waiting'
  t.attempt = (t.attempt ?? 1) + 1
  t.messageId = undefined
  t.result = undefined
  const step = t.hallStep!
  step.omitted = false
  step.started = undefined
  step.ended = undefined
  step.tokens = undefined
  step.long = false
}
export function rejectReport(s: State, t: TeamTask, e: unknown, allowRetry: boolean) {
  const step = t.hallStep!
  const format = e instanceof SyntaxError || e instanceof ZodError
  const issue = e instanceof ZodError ? e.issues[0]?.path.join('.') : undefined
  t.result = format
    ? issue
      ? `回复中的 ${issue} 不符合要求，请查看原始消息。`
      : '未能识别唯一的 JSON 回复，请查看原始消息。'
    : e instanceof Error
      ? ellipsizeCodeUnits(e.message, 500)
      : t.result || '未收到完成报告'
  t.status = 'failed'
  if (allowRetry && format && step.kind !== 'job' && t.messageId && (t.attempt ?? 1) < 2) {
    event(s, '调度', `${t.result} 仅向负责人请求一次格式修正。`, t.id)
    retryStep(t)
    return
  }
  event(s, '调度', t.result, t.id)
  if (allowRetry && step.kind === 'bid' && s.hall.phase === 'bidding' && (t.attempt ?? 1) >= 2) {
    step.omitted = true
    event(s, '调度', `${t.title} 连续失败，本轮排除该组。其他组继续协商。`, t.id)
    convene(s)
  }
}
