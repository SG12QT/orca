import { pmRun, pmCommand } from './pm-schema'
import { Hall, hallStep, hallCommand } from './hall-schema'
import { Office, directive, order } from './leader-schema'
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import { agentChatPermissionModes } from '../agent-launch/permissions/agent-chat-permission-support'

export const TeamSeat = lazyZodSchema(() =>
  z.object({
    botId: z.string().min(1),
    role: z.string().trim().min(1).max(48),
    access: z.enum(['discussion', 'review', 'work']),
    approval: z.enum(['ask', 'accept-edits', 'auto'])
  })
)
export type TeamSeat = z.infer<typeof TeamSeat>
export const TeamConfig = lazyZodSchema(() =>
  z.object({
    mode: z.enum(['discussion', 'execution']),
    parallelism: z.number().int().min(1).max(4).optional(),
    curatorBotId: z.string().min(1).optional(),
    autoReview: z.boolean().optional(),
    seats: z.array(TeamSeat).max(32)
  })
)
export type TeamConfig = z.infer<typeof TeamConfig>
const taskNumber = lazyZodSchema(() => z.number().int().positive())
const TaskDraft = lazyZodSchema(() =>
  z.object({
    title: z.string().trim().min(1).max(160),
    detail: z.string().trim().max(3000),
    botId: z.string().min(1),
    dependsOn: z.array(taskNumber).max(12),
    threadId: z.string().min(1).optional()
  })
)
const flowRef = () => ({ id: z.string().uuid(), version: z.number().int().positive() })
const flowBody = () => ({
  name: z.string().trim().min(1).max(100),
  steps: z
    .array(TaskDraft.omit({ threadId: true }).extend({ checkpoint: z.boolean().optional() }))
    .min(1)
    .max(16)
})
export const TeamTask = lazyZodSchema(() =>
  TaskDraft.extend({
    pmIndex: z.number().int().min(0).max(7).optional(),
    pmWrite: z.boolean().optional(),
    pmTokens: z.number().nonnegative().optional(),
    hallStep: hallStep.optional(),
    directive: directive.optional(),
    workflowName: z.string().optional(),
    workflowVersion: taskNumber.optional(),
    round: taskNumber.optional(),
    replaces: taskNumber.optional(),
    feedback: z.string().max(1000).optional(),
    superseded: z.boolean().optional(),
    paused: z.boolean().optional(),
    checkpoint: z.boolean().optional(),
    auditId: z.string().uuid().optional(),
    workflowRunId: z.string().uuid().optional(),
    attempt: z.number().int().nonnegative().optional(),
    id: taskNumber,
    status: z.enum(['draft', 'waiting', 'running', 'done', 'failed', 'verify', 'cancelled']),
    digestFor: taskNumber.optional(),
    captureReview: z.boolean().optional(),
    messageId: z.string().uuid().optional(),
    result: z.string().max(1600).optional()
  })
)
export type TeamTask = z.infer<typeof TeamTask>
export const ProjectTeam = lazyZodSchema(() =>
  TeamConfig.extend({
    pm: pmRun.optional(),
    hall: Hall.optional(),
    office: Office.optional(),
    workflows: z
      .array(z.object({ ...flowRef(), ...flowBody() }))
      .max(12)
      .optional(),
    tasks: z.array(TeamTask).max(64).optional()
  })
)
export type ProjectTeam = z.infer<typeof ProjectTeam>
export const TeamAction = lazyZodSchema(() =>
  z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('pm'), input: pmCommand }),
    z.object({ kind: z.literal('hall'), input: hallCommand }),
    z.object({ kind: z.literal('leader'), input: order }),
    z.object({
      kind: z.literal('saveFlow'),
      ...flowBody(),
      id: z.string().uuid().optional(),
      version: taskNumber.optional()
    }),
    z.object({ kind: z.literal('removeFlow'), ...flowRef() }),
    z.object({ kind: z.literal('planFlow'), ...flowRef(), threadId: z.string().min(1).optional() }),
    z.object({
      kind: z.literal('controlFlow'),
      run: z.string().uuid(),
      control: z.enum(['start', 'pause', 'resume', 'stop'])
    }),
    z.object({
      kind: z.literal('rework'),
      run: z.string().uuid(),
      task: taskNumber,
      reason: z.string().trim().min(1).max(1000)
    }),
    z.object({ kind: z.literal('configure'), config: TeamConfig }),
    z.object({ kind: z.literal('create'), draft: TaskDraft }),
    z.object({ kind: z.literal('start'), id: taskNumber.optional() }),
    z.object({ kind: z.literal('cancel'), id: taskNumber }),
    z.object({ kind: z.literal('accept'), id: taskNumber }),
    z.object({
      kind: z.literal('workflow'),
      botId: z.string().min(1),
      title: z.string().min(1).max(120),
      steps: z.array(z.string().trim().min(1).max(2500)).min(1).max(12)
    }),
    z.object({ kind: z.literal('clear') })
  ])
)
export type TeamAction = z.infer<typeof TeamAction>

export function seatFor(team: TeamConfig | undefined, botId: string): TeamSeat {
  return (
    team?.seats.find((seat) => seat.botId === botId) ?? {
      botId,
      role: '成员',
      access: 'discussion',
      approval: 'ask'
    }
  )
}
/** Knowledge review cannot inherit a developer's edit instructions or auto approval. */
export function taskSeat(team: ProjectTeam | undefined, botId: string, taskId?: number): TeamSeat {
  const seat = seatFor(team, botId)
  if (team?.pm) {
    const t = team.tasks?.find(
      (x) => x.id === taskId && x.botId === botId && x.status === 'running' && !x.superseded
    )
    if (
      team.pm.phase === 'working' &&
      team.pm.writes &&
      t?.pmWrite &&
      team.pm.plan.steps[t.pmIndex!]?.write
    ) {
      return seat
    }
    return { ...seat, approval: 'ask', access: 'review' }
  }
  if (team?.hall) {
    const task = team.tasks?.find((t) => t.id === taskId && t.botId === botId && !t.superseded)
    const step = task?.hallStep
    const pos = team.hall.teams
      .find((u) => u.id === step?.unitId)
      ?.staff.find((p) => p.botId === botId)
    return {
      ...seat,
      role: pos?.role ?? seat.role,
      approval: 'ask',
      access:
        step?.kind === 'job' &&
        step.write &&
        pos?.executor &&
        team.hall.authorized &&
        team.hall.phase === 'working' &&
        task?.status === 'running'
          ? 'work'
          : 'review'
    }
  }
  const partner = team?.tasks?.find((t) => t.id === taskId && t.botId === botId)?.directive?.partner
  if (partner && seat.access !== 'discussion') {
    return { ...seat, role: partner.role, access: 'review', approval: 'ask' }
  }
  if (
    taskId &&
    seat.access === 'work' &&
    team?.tasks?.some((t) => t.id === taskId && t.botId === botId && t.digestFor)
  ) {
    return { ...seat, access: 'review', approval: 'ask' }
  }
  return seat
}

export function teamApprovals(agent: string): TeamSeat['approval'][] {
  return (agentChatPermissionModes(agent)?.modes ?? []).filter((mode) => mode !== 'full-access')
}

export function checkConfig(
  config: TeamConfig,
  bots: readonly { id: string; agent: string }[]
): void {
  if (
    config.seats.length !== bots.length ||
    new Set(config.seats.map((s) => s.botId)).size !== bots.length
  ) {
    throw new Error('成员已变化，请重新设置分工')
  }
  if (
    config.curatorBotId &&
    !config.seats.some((s) => s.botId === config.curatorBotId && s.access !== 'discussion')
  ) {
    throw new Error('知识整理人需要审查或执行权限')
  }
  for (const seat of config.seats) {
    const bot = bots.find((b) => b.id === seat.botId)
    if (
      !bot ||
      (seat.access !== 'work' && seat.approval !== 'ask') ||
      (seat.access !== 'discussion' && !teamApprovals(bot.agent).includes(seat.approval))
    ) {
      throw new Error('成员或审批方式不可用')
    }
  }
}
