import { randomUUID } from 'node:crypto'
import { mkdir, readFile, realpath, lstat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { constants } from 'node:fs'
import { access } from 'node:fs/promises'
import { durableWriteTempPath, writeFileDurable } from '../filesystem/durable-file-write'
import { workflowSteps, type PackageItem } from '../../shared/bots/role-package'

const validator = `from pathlib import Path
import sys

def validate():
    text = (Path(__file__).resolve().parent.parent / "SKILL.md").read_text(encoding="utf-8")
    if not text.startswith("---\\nname: role-") or "\\ndescription: " not in text or not text.split("---", 2)[-1].strip():
        return 1
    print("SKILL.md OK")
    return 0

if __name__ == "__main__":
    sys.exit(validate())
`
export function artifacts(id: string, item: PackageItem) {
  if (!/^[a-f0-9-]{36}$/u.test(id)) {
    throw new Error('能力标识异常')
  }
  if (item.kind === 'workflow') {
    return [
      {
        name: 'workflow.json',
        text: JSON.stringify(
          { schema: 1, title: item.title, steps: workflowSteps(item.content) },
          null,
          2
        )
      }
    ]
  }
  if (item.kind !== 'skill') {
    return []
  }
  return [
    {
      name: 'SKILL.md',
      text: `---\nname: role-${id}\ndescription: ${JSON.stringify(item.title)}\n---\n\n${item.content}\n`
    },
    { name: 'scripts/validate.py', text: validator }
  ]
}
async function directory(root: string) {
  const base = resolve(root, '..', 'role-packages')
  await mkdir(base, { recursive: true, mode: 0o700 })
  if (
    (await lstat(base)).isSymbolicLink() ||
    (await realpath(base)) !== join(await realpath(resolve(root, '..')), 'role-packages')
  ) {
    throw new Error('能力目录异常')
  }
  return base
}
export async function materialize(root: string, item: PackageItem) {
  const id = randomUUID()
  const files = artifacts(id, item)
  if (!files.length) {
    return { ...item, id }
  }
  const dir = join(await directory(root), id)
  await mkdir(dir, { mode: 0o700 })
  for (const file of files) {
    if (file.name.startsWith('scripts/')) {
      await mkdir(join(dir, 'scripts'), { mode: 0o700 })
    }
    const path = join(dir, file.name)
    await writeFileDurable(durableWriteTempPath(path), path, file.text, 0o600)
  }
  return { ...item, id, asset: true as const }
}
export async function filesFor(root: string, item: PackageItem & { id: string; asset?: boolean }) {
  if (!item.asset) {
    return undefined
  }
  const files = artifacts(item.id, item)
  const base = await directory(root)
  for (const file of files) {
    const path = join(base, item.id, file.name)
    if (
      (await realpath(path)) !== join(await realpath(base), item.id, file.name) ||
      (await lstat(path)).nlink !== 1 ||
      (await readFile(path, 'utf8')) !== file.text
    ) {
      throw new Error('能力文件已变动，请检查安装目录')
    }
  }
  return files.map((file) => join(base, item.id, file.name))
}
async function exists(path: string, mode = constants.F_OK) {
  try {
    await access(path, mode)
    return true
  } catch {
    return false
  }
}
export async function support() {
  const python = process.platform === 'win32' ? ['python.exe', 'py.exe'] : ['python3']
  const available = await Promise.all(
    (process.env.PATH ?? '')
      .split(process.platform === 'win32' ? ';' : ':')
      .filter(Boolean)
      .flatMap((dir) => python.map((name) => exists(join(dir, name), constants.X_OK)))
  )
  const cann = process.env.ASCEND_HOME_PATH ?? '/usr/local/Ascend/ascend-toolkit/latest'
  return [
    process.platform,
    process.arch,
    ...(available.some(Boolean) ? ['python'] : []),
    ...((await exists(join(cann, 'bin', 'atc'), constants.X_OK)) ? ['cann'] : []),
    ...((await exists('/dev/davinci0')) ? ['npu'] : [])
  ]
}
