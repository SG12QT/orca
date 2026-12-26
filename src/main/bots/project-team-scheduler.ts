import { transitionPm, pmPrompt } from '../../shared/bots/pm-engine'
import { transitionHall } from '../../shared/bots/hall-engine'
import { hallPrompt } from '../../shared/bots/hall-prompt'
import { operationUsage } from '../usage/model-usage-ledger'
import { transitionTeam } from '../../shared/bots/leader-transition'
import { leadPrompt } from '../../shared/bots/leader-engine'
import { collect } from './project-review-inbox'
import { botsRootFolder } from './bot-home'
import { randomUUID } from 'node:crypto'
import { runKeyedSerializedOperation } from '../../shared/concurrency/keyed-serialized-operations'
import { seatFor, type TeamTask } from '../../shared/bots/project-team'
import { taskVerdict, readyTask } from '../../shared/bots/project-team-tasks'
import {
  fitBotGroupContext,
  type BotGroup,
  type BotGroupMessage
} from '../../shared/bots/bot-group'
import type { BotGroupRuntime } from './bot-group-runtime'
import { isGroupTurnStopped } from './bot-group-stopped-turn'
import { requireGroupBots } from './bot-group-membership'
import { reserveGroupTurns } from './bot-group-turn-reservation'
import { botGroupMessageSummary } from './bot-group-attachments'
import { deliverTurn } from './bot-group-delivery'
import { resolveTeamWorkspace } from './bot-group-workspace'
import { requireStructuredHost } from './bot-chat-session'
import { sliceTailAtCodeUnitLimit } from '../../shared/text/surrogate-safe-text-slice'

function persist(groups: BotGroupRuntime, group: BotGroup, task: TeamTask, raw?: string) {
  if (!group.team) {
    throw new Error('团队已关闭')
  }
  const next = {
    ...group,
    revision: group.revision + 1,
    team: group.team.pm
      ? transitionPm(group.team, task)
      : task.hallStep
        ? transitionHall(group.team, task, raw)
        : task.directive
          ? transitionTeam(group.team, task, raw, randomUUID)
          : { ...group.team, tasks: group.team.tasks?.map((t) => (t.id === task.id ? task : t)) }
  }
  groups.store.put(next)
  return next
}

function settle(groups: BotGroupRuntime, group: BotGroup, task: TeamTask) {
  const post = task.messageId && groups.store.message(task.messageId)
  if (
    !post ||
    post.groupId !== group.id ||
    post.teamTaskId !== task.id ||
    post.turns[0]?.botId !== task.botId
  ) {
    return persist(groups, group, { ...task, status: 'failed', result: '未找到任务对应的消息' })
  }
  const turn = post.turns[0]
  const verdict = taskVerdict(turn, isGroupTurnStopped(groups, post, turn))
  const recovered =
    verdict === 'verify' &&
    task.hallStep?.kind === 'bid' &&
    turn.outcome === 'success' &&
    turn.reply &&
    !turn.reply.includes('TEAM_BLOCKED')
  const status = recovered ? 'done' : verdict === 'done' && task.checkpoint ? 'verify' : verdict
  if (status === 'running') {
    return group
  }
  if (task.hallStep || group.team?.pm) {
    let tokens: number | undefined
    try {
      tokens = operationUsage(turn.sessionId, turn.operationId)?.tokens
    } catch {
      tokens = undefined
    }
    task = !task.hallStep
      ? { ...task, pmTokens: tokens }
      : { ...task, hallStep: { ...task.hallStep, tokens } }
  }
  const updated = persist(
    groups,
    group,
    {
      ...task,
      status,
      result: sliceTailAtCodeUnitLimit(
        turn.error || turn.reply || turn.outcome || '未收到完成报告',
        1600
      )
    },
    turn.reply ?? undefined
  )
  if (
    status === 'done' &&
    task.digestFor &&
    task.captureReview &&
    group.team?.autoReview &&
    group.team.curatorBotId === task.botId &&
    turn.reply
  ) {
    void collect(botsRootFolder(), updated, { ...task, status }, turn.reply).catch(() =>
      console.warn('[team] automatic candidate skipped; review the task manually')
    )
  }
  return updated
}

async function launch(
  groups: BotGroupRuntime,
  group: BotGroup,
  task: TeamTask
): Promise<BotGroupMessage> {
  const workspace = group.teamWorkspace
  if (!workspace || seatFor(group.team, task.botId).access === 'discussion') {
    throw new Error('成员未获任务授权')
  }
  const room = groups.store.room(group.id, task.threadId)
  const [bot] = requireGroupBots(groups, [task.botId], workspace.id)
  const member = room.members.find((m) => m.botId === task.botId)
  if (!member || bot.paused) {
    throw new Error('成员不在团队中或已暂停')
  }
  await resolveTeamWorkspace(groups, workspace.id, workspace)
  const host = await requireStructuredHost(groups.runtime, { refuseDuringShutdown: true })
  if (await (await host.journalReads(member.sessionId)).runningRequest()) {
    throw new Error('成员正在处理其他消息，请稍后重试')
  }
  const { turns, contexts } = await reserveGroupTurns(
    groups,
    room,
    task.threadId,
    [bot],
    [task.botId]
  )
  if (!groups.ownsDatabase() || turns.length !== 1) {
    throw new Error('无法预留任务会话')
  }
  if (task.directive || task.hallStep || group.team?.pm) {
    contexts.set(turns[0].operationId, '[]')
  }
  const dependencies = group.team?.tasks
    ?.filter((t) => task.dependsOn.includes(t.id))
    .map((t) => ({
      id: t.id,
      title: t.title,
      team:
        group.team?.hall?.teams.find((x) => x.id === t.hallStep?.unitId)?.name ??
        t.directive?.partner?.name,
      role: t.directive?.partner?.role,
      report: t.result?.slice(-1000)
    }))
  if (dependencies?.length) {
    const op = turns[0].operationId
    const history = contexts.get(op) ?? '[]'
    contexts.set(
      op,
      fitBotGroupContext([...JSON.parse(history), { dependencyReports: dependencies }], 1)
    )
  }
  const id = randomUUID()
  let post!: BotGroupMessage
  // The board and the durable native dispatch must survive or roll back together.
  groups.store.transaction(() => {
    post = groups.store.append(
      {
        id,
        groupId: group.id,
        threadId: task.threadId,
        teamTaskId: task.id,
        author: { kind: 'owner' },
        createdAt: Date.now(),
        followUps: 'queue',
        turns,
        text: [
          `#${task.id} · ${task.title}`,
          task.detail,
          group.team?.pm ? pmPrompt(group.team, task) : undefined,
          task.hallStep && group.team ? hallPrompt(group.team, task) : undefined,
          task.directive && group.team ? leadPrompt(group.team, task) : undefined,
          task.feedback ? `返工要求（原步骤 #${task.replaces}）\n${task.feedback}` : undefined
        ]
          .filter(Boolean)
          .join('\n')
      },
      contexts,
      botGroupMessageSummary
    )
    persist(groups, group, { ...task, status: 'running', messageId: id })
  })
  return post
}

export function scheduleTeam(groups: BotGroupRuntime, groupId: string): void {
  void runKeyedSerializedOperation(groups.queues, groupId, async () => {
    if (!groups.ownsDatabase() || !groups.runtime.bots.enabled()) {
      return
    }
    const group = groups.store.get(groupId)
    if (group.team?.mode !== 'execution' || !group.teamWorkspace) {
      return
    }
    let current = group
    for (const running of group.team.tasks ?? []) {
      if (running.status === 'running') {
        current = settle(groups, current, running)
      }
    }
    if (current !== group) {
      groups.changed(groupId)
    }
    const task = readyTask(current.team?.tasks ?? [], current.team?.parallelism)
    if (!task) {
      return
    }
    let post: BotGroupMessage
    try {
      post = await launch(groups, current, task)
    } catch (error) {
      if (!groups.ownsDatabase()) {
        return
      }
      persist(groups, current, { ...task, status: 'failed', result: String(error).slice(0, 1000) })
      groups.changed()
      scheduleTeam(groups, groupId)
      return
    }
    groups.changed()
    void deliverTurn(groups, post, post.turns[0])
    // Re-enter the serialized queue with a fresh revision before reserving another session.
    if ((current.team?.parallelism ?? 1) > 1) {
      scheduleTeam(groups, groupId)
    }
  }).catch((error: unknown) => console.warn('[team] task dispatch failed', error))
}
