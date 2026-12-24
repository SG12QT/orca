import { ensureDesktopHub } from './desktop-resource-hub'
import type { ProjectResources } from '../../shared/bots/project-resources'
import { z } from 'zod'

type Submission = Extract<ProjectResources, { action: 'publishKnowledge' }>
const endpoint = 'http://127.0.0.1:8100/api/knowledge'
const entry = z.object({ id: z.string().min(1), title: z.string() })
const pending = new Set<string>()

export async function publishReviewedKnowledge(input: Submission) {
  await ensureDesktopHub()
  const key = input.title.normalize('NFKC').toLowerCase()
  if (pending.has(key)) {
    throw new Error('同名知识正在发布')
  }
  pending.add(key)
  try {
    const options = { redirect: 'error', signal: AbortSignal.timeout(10000) } as const
    const response = await fetch(endpoint, options)
    if (!response.ok) {
      throw new Error('无法检查全局知识库')
    }
    const list = entry.array().parse(await response.json())
    if (list.some((item) => item.title.trim().normalize('NFKC').toLowerCase() === key)) {
      throw new Error('全局知识库已有同名条目，请核对后再发布')
    }
    const payload = {
      title: input.title,
      content: input.content,
      source: input.source,
      category: '项目经验',
      tags: ['Orca'],
      enabled: true
    }
    const saved = await fetch(endpoint, {
      ...options,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })
    if (!saved.ok) {
      throw new Error('资源中心未接受知识条目，请先核对资源中心')
    }
    const result = entry.extend({ content: z.string() }).parse(await saved.json())
    if (result.title !== input.title || result.content !== input.content) {
      throw new Error('请到资源中心核对保存结果')
    }
    return { id: `knowledge:${result.id}` }
  } finally {
    pending.delete(key)
  }
}
