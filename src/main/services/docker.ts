import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { DockerContainerInfo } from '../../shared/types'
import { systemPath } from '../platform'

const execFileAsync = promisify(execFile)

const CONTAINER_ID = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/

/**
 * 兼容常见 Docker 运行时：Docker Desktop、Colima、OrbStack、Rancher Desktop、
 * MacPorts / Homebrew 安装的 CLI。CLI 会自行读取 ~/.docker/config.json 里的当前 context。
 */
function dockerCandidates(): string[] {
  return [
    '/opt/homebrew/bin/docker',
    '/usr/local/bin/docker',
    join(homedir(), '.orbstack/bin/docker'),
    join(homedir(), '.rd/bin/docker'),
    join(homedir(), '.docker/bin/docker'),
    '/Applications/Docker.app/Contents/Resources/bin/docker',
    '/opt/local/bin/docker',
    '/usr/bin/docker'
  ]
}

function dockerBinary(): string {
  for (const candidate of dockerCandidates()) {
    if (existsSync(candidate)) return candidate
  }
  return 'docker'
}

function dockerEnv(): NodeJS.ProcessEnv {
  const path = [
    '/opt/homebrew/bin',
    '/usr/local/bin',
    join(homedir(), '.orbstack/bin'),
    join(homedir(), '.rd/bin'),
    join(homedir(), '.docker/bin'),
    systemPath()
  ].join(':')
  return { ...process.env, PATH: path }
}

async function runDocker(args: string[], timeout = 20_000): Promise<string> {
  const { stdout } = await execFileAsync(dockerBinary(), args, {
    timeout,
    maxBuffer: 8 * 1024 * 1024,
    env: dockerEnv()
  })
  return stdout
}

function parseLabels(value: string | undefined): Record<string, string> {
  const labels: Record<string, string> = {}
  if (!value) return labels
  for (const item of value.split(',')) {
    const index = item.indexOf('=')
    if (index <= 0) continue
    labels[item.slice(0, index)] = item.slice(index + 1)
  }
  return labels
}

export async function listDockerContainers(): Promise<DockerContainerInfo[]> {
  const stdout = await runDocker(['ps', '-a', '--format', '{{json .}}'])
  const containers: DockerContainerInfo[] = []
  for (const line of stdout.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    try {
      const raw = JSON.parse(trimmed) as Record<string, string>
      const labels = parseLabels(raw.Labels)
      containers.push({
        id: raw.ID ?? '',
        name: raw.Names ?? '',
        image: raw.Image ?? '',
        state: (raw.State ?? '').toLowerCase(),
        status: raw.Status ?? '',
        ports: raw.Ports ?? '',
        composeProject: labels['com.docker.compose.project'],
        composeService: labels['com.docker.compose.service']
      })
    } catch {
      // 忽略无法解析的单行
    }
  }
  return containers.sort(
    (a, b) =>
      (a.composeProject ?? '￿').localeCompare(b.composeProject ?? '￿') ||
      a.name.localeCompare(b.name)
  )
}

export async function dockerContainerAction(
  id: string,
  action: 'start' | 'stop' | 'restart'
): Promise<void> {
  if (!CONTAINER_ID.test(id)) throw new Error('容器标识不合法')
  await runDocker([action, id], 90_000)
}

interface LogStream {
  child: ChildProcess
  listeners: Set<(lines: string[]) => void>
  buffer: string
}

const streams = new Map<string, LogStream>()

export function followDockerLogs(id: string, listener: (lines: string[]) => void): void {
  if (!CONTAINER_ID.test(id)) throw new Error('容器标识不合法')
  let entry = streams.get(id)
  if (!entry) {
    const child = spawn(dockerBinary(), ['logs', '--tail', '300', '-f', id], {
      env: dockerEnv()
    })
    entry = { child, listeners: new Set(), buffer: '' }
    streams.set(id, entry)
    const consume = (chunk: Buffer): void => {
      const stream = streams.get(id)
      if (!stream) return
      stream.buffer += chunk.toString('utf8')
      const parts = stream.buffer.split('\n')
      stream.buffer = parts.pop() ?? ''
      const lines = parts.map((line) => line.replace(/\r$/, ''))
      if (lines.length > 0) {
        stream.listeners.forEach((callback) => callback(lines))
      }
    }
    child.stdout?.on('data', consume)
    child.stderr?.on('data', consume)
    child.on('close', () => streams.delete(id))
    child.on('error', () => streams.delete(id))
  }
  entry.listeners.add(listener)
}

export function unfollowDockerLogs(id: string, listener: (lines: string[]) => void): void {
  const entry = streams.get(id)
  if (!entry) return
  entry.listeners.delete(listener)
  if (entry.listeners.size === 0) {
    entry.child.kill()
    streams.delete(id)
  }
}
