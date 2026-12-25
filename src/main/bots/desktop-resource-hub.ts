import { spawn } from 'node:child_process'
import { access, readFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const revision = '6ab2763846d98eb76d70d69d6e61a91d34d7a700'
const origin = 'http://127.0.0.1:8100'
let directory: string | undefined
let starting: Promise<void> | undefined

async function available() {
  try {
    const response = await fetch(`${origin}/api/orca/status`, {
      redirect: 'error',
      signal: AbortSignal.timeout(2500)
    })
    const info = response.ok ? ((await response.json()) as Record<string, unknown>) : null
    if (info?.product !== 'allinone' || info.protocol !== 1 || info.surface !== 'management') {
      throw new Error('All-in-One · 8100')
    }
    return true
  } catch (error) {
    if (
      error instanceof Error &&
      (error.cause as NodeJS.ErrnoException | undefined)?.code === 'ECONNREFUSED'
    ) {
      return false
    }
    throw error
  }
}

async function start(root: string) {
  if (await available()) {
    return
  }
  const info = JSON.parse(await readFile(join(root, 'orca.json'), 'utf8')) as Record<
    string,
    unknown
  >
  if (
    info.revision !== revision ||
    info.schema !== 1 ||
    typeof info.dataDir !== 'string' ||
    !isAbsolute(info.dataDir)
  ) {
    throw new Error('Invalid All-in-One runtime manifest')
  }
  await access(join(info.dataDir, 'hub.sqlite3'))
  const binary = join(root, process.platform === 'win32' ? 'node.exe' : 'node')
  const env: NodeJS.ProcessEnv = { ...process.env, ALLINONE_DATA_DIR: info.dataDir }
  delete env.NODE_PATH
  delete env.NODE_OPTIONS
  delete env.ELECTRON_RUN_AS_NODE
  const child = spawn(binary, ['dist/server/index.js', '--port', '8100', '--agent-port', '8101'], {
    cwd: root,
    env,
    windowsHide: true,
    detached: true,
    stdio: 'ignore'
  })
  let failure: Error | undefined
  child.on('error', (error) => {
    failure = error
  })
  child.unref()
  // The Hub also serves independent MCP clients and must survive a desktop restart.
  for (let i = 0; i < 90; i++) {
    await delay(400)
    if (await available()) {
      return
    }
    if (failure || child.exitCode !== null) {
      throw failure ?? new Error('All-in-One failed to start. Check ports 8100 and 8101.')
    }
  }
  throw new Error('All-in-One startup timed out')
}

export async function ensureDesktopHub() {
  if (!directory) {
    return
  }
  starting ??= start(directory).finally(() => {
    starting = undefined
  })
  await starting
}

export async function initializeDesktopHub(resourcesPath: string) {
  const root = join(resourcesPath, 'orca-allinone', revision)
  try {
    await access(join(root, 'orca.json'))
  } catch {
    return
  }
  directory = root
  await ensureDesktopHub()
}
