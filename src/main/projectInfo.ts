import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { systemPath } from './platform'

const execFileAsync = promisify(execFile)

export interface GitInfo {
  branch?: string
  dirty?: boolean
}

interface CacheEntry {
  at: number
  value: GitInfo
}

const CACHE_TTL_MS = 10_000
const cache = new Map<string, CacheEntry>()

async function git(cwd: string, args: string[], timeout: number): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync('git', ['-C', cwd, ...args], {
      timeout,
      maxBuffer: 256 * 1024,
      env: { ...process.env, PATH: systemPath() }
    })
    return stdout
  } catch {
    return null
  }
}

/** 读取工作目录的 git 分支与未提交改动；非仓库返回空对象。 */
export async function readGitInfo(cwd: string | undefined): Promise<GitInfo> {
  if (!cwd) return {}
  const cached = cache.get(cwd)
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.value

  const value: GitInfo = {}
  const branch = (await git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD'], 1500))?.trim()
  if (branch) {
    value.branch = branch
    const status = await git(cwd, ['status', '--porcelain', '--untracked-files=no'], 2000)
    if (status !== null) value.dirty = status.trim().length > 0
  }
  cache.set(cwd, { at: Date.now(), value })
  return value
}

const FRAMEWORK_HINTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bvite\b|vite\.js/i, 'Vite'],
  [/\bnext(-server|\.js)?\b/i, 'Next.js'],
  [/\bnuxt\b/i, 'Nuxt'],
  [/react-scripts/i, 'CRA'],
  [/\bastro\b/i, 'Astro'],
  [/\bsvelte-kit\b|\bsvelte\b/i, 'Svelte'],
  [/\bremix\b/i, 'Remix'],
  [/\bgatsby\b/i, 'Gatsby'],
  [/\buvicorn\b|\bfastapi\b/i, 'FastAPI'],
  [/\bgunicorn\b/i, 'Gunicorn'],
  [/\bmanage\.py\s+runserver\b|\bdjango\b/i, 'Django'],
  [/\bflask\b/i, 'Flask'],
  [/\bspring\b|java\s+-jar/i, 'Spring'],
  [/\bgo\s+run\b/i, 'Go'],
  [/php\s+-S/i, 'PHP'],
  [/\brails\b|\bpuma\b/i, 'Rails'],
  [/\bnest(js)?\b/i, 'NestJS'],
  [/\bcargo\s+run\b/i, 'Rust'],
  [/\bcelery\b/i, 'Celery']
]

/** 从完整启动命令推断框架，识别不到时返回 undefined。 */
export function detectFramework(commandLine: string | undefined): string | undefined {
  if (!commandLine) return undefined
  for (const [pattern, name] of FRAMEWORK_HINTS) {
    if (pattern.test(commandLine)) return name
  }
  return undefined
}
