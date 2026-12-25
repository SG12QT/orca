import { createHash } from 'node:crypto'
import { lstat, mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { Bot } from '../../shared/bot-types'
import { botHomeFolder, botsRootFolder } from './bot-home'
import { ownPath, validPartName, within, type Home } from './sharing/bot-share-own-path'
import { ownSkillFiles } from './sharing/bot-share-skills'

async function ownedFile(home: Home, name: string, limit: number) {
  const source = await ownPath(home, name)
  if (!source || source === 'linked' || !within(home.real, source.own)) {
    throw new Error('Bot 文件缺失或指向外部目录')
  }
  const stat = await lstat(source.own)
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > limit) {
    throw new Error('Bot 文件类型或大小不支持')
  }
  const bytes = await readFile(source.own)
  if (bytes.length !== stat.size) {
    throw new Error('Bot 文件已变化，请重试')
  }
  return bytes
}

async function profile(bot: Bot, root: string) {
  const path = botHomeFolder(bot, root)
  const base = await realpath(root)
  const home = { path, real: await realpath(path) }
  if (
    dirname(home.real) !== base ||
    home.real !== join(base, bot.folder) ||
    (await lstat(path)).isSymbolicLink()
  ) {
    throw new Error('Bot 目录不可用')
  }
  const record = JSON.parse((await ownedFile(home, 'bot.json', 1024 * 1024)).toString('utf8'))
  if (record.id !== bot.id) {
    throw new Error('Bot 身份已变化')
  }
  const soul = (await ownedFile(home, 'SOUL.md', 64000)).toString('utf8')
  const dir = await ownPath(home, 'skills')
  const skills: string[] = []
  if (dir && dir !== 'linked') {
    for (const item of await readdir(dir.own, { withFileTypes: true })) {
      if (!item.isDirectory() || !validPartName(item.name)) {
        continue
      }
      const entry = await ownPath(home, 'skills', item.name, 'SKILL.md')
      if (entry && entry !== 'linked') {
        skills.push(item.name)
      }
    }
  }
  if (skills.length > 64) {
    throw new Error('专属 Skill 数量超过 64')
  }
  return { home, soul, skills: skills.sort() }
}

// Only called inside makeBotsHome's unpublished, rollback-protected folder.
export async function inheritProjectProfile(
  parent: Bot,
  root: string,
  destination: string,
  name: string,
  reuse?: { source: string; destination: string }
) {
  if (
    parent.projectId ||
    parent.shareViewer ||
    parent.hostId !== 'local' ||
    parent.teamRepoId !== reuse?.source ||
    (!reuse && parent.teamParentId) ||
    (reuse && (!reuse.destination || reuse.source === reuse.destination))
  ) {
    throw new Error('来源 Bot 或目标项目无效')
  }
  const { home, soul, skills } = await profile(parent, root)
  let total = 0
  for (const skill of skills) {
    const files = await ownSkillFiles(join(home.real, 'skills', skill))
    if (!files.some((f) => f.path === 'SKILL.md')) {
      throw new Error('Skill 入口缺失')
    }
    for (const file of files) {
      total += file.size
      const relative = join('skills', skill, file.path)
      const output = join(destination, relative)
      if (total > 64 * 1024 * 1024 || !within(join(destination, 'skills', skill), output)) {
        throw new Error('Skill 超出复制范围或大小限制')
      }
      const data = await ownedFile(home, relative, file.size)
      if (createHash('sha256').update(data).digest('hex') !== file.exactSha256) {
        throw new Error('Skill 已变化，请重试')
      }
      await mkdir(dirname(output), { recursive: true })
      await writeFile(output, data, { flag: 'wx', mode: file.executable ? 0o700 : 0o600 })
    }
  }
  return `# ${name}\n\n${soul.replace(/^# [^\r\n]*\r?\n/u, '').trimStart()}`
}

export async function projectMemberProfile(bot: Bot | undefined, root?: string) {
  if (!bot?.teamRepoId || !bot.teamParentId) {
    return undefined
  }
  const { soul, skills, home } = await profile(bot, root ?? botsRootFolder())
  return {
    duties: soul,
    skillFiles: skills.map((name) => join(home.real, 'skills', name, 'SKILL.md'))
  }
}
