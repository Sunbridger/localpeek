import { open, opendir, realpath, stat } from 'node:fs/promises'
import { extname, join, sep } from 'node:path'

export interface SqliteScanFile {
  path: string
  name: string
  size: number
  mtime: number
}

export interface SqliteScanSkip {
  path: string
  reason: string
}

export interface SqliteScanResult {
  files: SqliteScanFile[]
  skipped: SqliteScanSkip[]
  visitedDirs: number
  truncated: boolean
  elapsedMs: number
}

export interface SqliteScanOptions {
  roots: string[]
  maxDepth: number
  maxFileSizeMb: number
  ignoreDirs: string[]
}

const SQLITE_HEADER = Buffer.from('SQLite format 3\u0000', 'utf8')
const EXTENSIONS = new Set(['.db', '.sqlite', '.sqlite3', '.db3'])
const DEFAULT_IGNORED = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.turbo',
  '.cache',
  '.venv',
  'venv',
  'Pods',
  'Library',
  '.Trash'
])

const MAX_DIRS = 5000
const MAX_FILES = 200
const TIMEOUT_MS = 15_000
const CONCURRENCY = 4

export function isSqliteHeader(buffer: Buffer): boolean {
  return buffer.length >= SQLITE_HEADER.length && buffer.subarray(0, 16).equals(SQLITE_HEADER)
}

export function isSqliteFileName(name: string): boolean {
  if (/-wal$|-shm$|-journal$/i.test(name)) return false
  return EXTENSIONS.has(extname(name).toLowerCase())
}

function shouldIgnoreDirectory(name: string, ignore: Set<string>): boolean {
  return ignore.has(name)
}

async function readHeader(path: string): Promise<Buffer> {
  const handle = await open(path, 'r')
  try {
    const buffer = Buffer.alloc(16)
    const { bytesRead } = await handle.read(buffer, 0, 16, 0)
    return buffer.subarray(0, bytesRead)
  } finally {
    await handle.close()
  }
}

/** 在限定目录与深度内查找 SQLite 文件；不跟随符号链接。 */
export async function scanSqliteFiles(options: SqliteScanOptions): Promise<SqliteScanResult> {
  const started = Date.now()
  const files: SqliteScanFile[] = []
  const skipped: SqliteScanSkip[] = []
  const ignore = new Set([...DEFAULT_IGNORED, ...options.ignoreDirs.map((item) => item.trim())])
  const maxFileBytes = Math.max(options.maxFileSizeMb, 1) * 1024 * 1024
  const maxDepth = Math.min(Math.max(Math.trunc(options.maxDepth) || 3, 1), 8)
  const deadline = started + TIMEOUT_MS
  let visitedDirs = 0
  let truncated = false

  const roots: string[] = []
  for (const raw of options.roots) {
    try {
      const resolved = await realpath(raw)
      const info = await stat(resolved)
      if (!info.isDirectory()) {
        skipped.push({ path: raw, reason: '不是目录' })
        continue
      }
      roots.push(resolved)
    } catch {
      skipped.push({ path: raw, reason: '无法访问目录' })
    }
  }
  roots.sort((a, b) => a.length - b.length)
  const mergedRoots: string[] = []
  for (const root of roots) {
    if (mergedRoots.some((parent) => root === parent || root.startsWith(parent + sep))) continue
    mergedRoots.push(root)
  }

  const queue: Array<{ dir: string; depth: number }> = mergedRoots.map((dir) => ({ dir, depth: 0 }))
  let active = 0

  await new Promise<void>((resolve) => {
    const walk = async (dir: string, depth: number): Promise<void> => {
      try {
        const handle = await opendir(dir)
        for await (const entry of handle) {
          if (Date.now() > deadline || files.length >= MAX_FILES) {
            truncated = true
            break
          }
          if (entry.isSymbolicLink()) continue
          const fullPath = join(dir, entry.name)
          if (entry.isDirectory()) {
            if (depth >= maxDepth || shouldIgnoreDirectory(entry.name, ignore)) continue
            queue.push({ dir: fullPath, depth: depth + 1 })
            continue
          }
          if (!entry.isFile() || !isSqliteFileName(entry.name)) continue
          try {
            const info = await stat(fullPath)
            if (info.size > maxFileBytes) {
              skipped.push({ path: fullPath, reason: '超过大小上限' })
              continue
            }
            const header = await readHeader(fullPath)
            if (!isSqliteHeader(header)) {
              skipped.push({ path: fullPath, reason: '不是 SQLite 文件' })
              continue
            }
            files.push({
              path: fullPath,
              name: entry.name,
              size: info.size,
              mtime: info.mtimeMs
            })
          } catch {
            skipped.push({ path: fullPath, reason: '无法读取文件' })
          }
        }
      } catch {
        skipped.push({ path: dir, reason: '无法读取目录' })
      }
    }

    const pump = (): void => {
      if (Date.now() > deadline) {
        truncated = true
        if (active === 0) resolve()
        return
      }
      while (active < CONCURRENCY && queue.length > 0) {
        if (visitedDirs >= MAX_DIRS || files.length >= MAX_FILES) {
          truncated = true
          if (active === 0) resolve()
          return
        }
        const item = queue.shift()!
        visitedDirs += 1
        active += 1
        void walk(item.dir, item.depth).finally(() => {
          active -= 1
          pump()
        })
      }
      if (active === 0 && queue.length === 0) resolve()
    }
    pump()
  })

  return {
    files: files.sort((a, b) => a.path.localeCompare(b.path)),
    skipped,
    visitedDirs,
    truncated,
    elapsedMs: Date.now() - started
  }
}
