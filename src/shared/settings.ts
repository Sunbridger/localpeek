export type PortRange = [number, number]

export interface AppSettings {
  /** 自动发现扫描的主机 */
  scanHost: string
  /** 常用数据库端口 + 额外扫描区间 */
  dbPorts: number[]
  dbPortRanges: PortRange[]
  /** Web 应用端口区间 */
  webPortRanges: PortRange[]
  /** Redis 逻辑库数量（db0..N-1） */
  redisDbs: number
  /** Web 端口历史保留条数 */
  webHistoryLimit: number
  /** 按自动识别出的项目键覆盖显示名；相同名称即视为合并 */
  projectOverrides: Record<string, string>
  /** SQLite 文件发现范围 */
  sqliteDiscovery: {
    enabled: boolean
    roots: string[]
    maxDepth: number
    maxFileSizeMb: number
    ignoreDirs: string[]
    runOnStartup: boolean
    runOnRescan: boolean
  }
}

export const DEFAULT_SETTINGS: AppSettings = {
  scanHost: '127.0.0.1',
  dbPorts: [3306, 3307, 3308, 6379, 6380, 6479],
  dbPortRanges: [
    [3300, 3400],
    [6300, 6400]
  ],
  webPortRanges: [
    [1234, 1240],
    [3000, 3100],
    [4000, 4100],
    [4173, 4180],
    [4200, 4300],
    [4321, 4330],
    [5000, 5100],
    [5170, 5200],
    [5500, 5510],
    [6000, 6100],
    [7000, 7100],
    [8000, 8100],
    [8880, 8900],
    [9000, 9100],
    [9200, 9300]
  ],
  redisDbs: 16,
  webHistoryLimit: 50,
  projectOverrides: {},
  sqliteDiscovery: {
    enabled: false,
    roots: [],
    maxDepth: 3,
    maxFileSizeMb: 1024,
    ignoreDirs: [],
    runOnStartup: false,
    runOnRescan: false
  }
}

function isPort(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 65535
}

function sanitizePorts(value: unknown, fallback: number[]): number[] {
  if (!Array.isArray(value)) return [...fallback]
  const ports: number[] = []
  for (const item of value) {
    if (!isPort(item) || ports.includes(item)) continue
    ports.push(item)
  }
  return ports.length > 0 ? ports : [...fallback]
}

function sanitizeRanges(value: unknown, fallback: PortRange[]): PortRange[] {
  if (!Array.isArray(value)) return fallback.map(([start, end]) => [start, end] as PortRange)
  const ranges: PortRange[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (!Array.isArray(item) || item.length !== 2) continue
    const [start, end] = item
    if (!isPort(start) || !isPort(end) || start > end) continue
    const key = `${start}:${end}`
    if (seen.has(key)) continue
    seen.add(key)
    ranges.push([start, end])
  }
  return ranges.length > 0
    ? ranges
    : fallback.map(([start, end]) => [start, end] as PortRange)
}

function sanitizeHost(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_SETTINGS.scanHost
  const host = value.trim()
  if (!host || /\s/.test(host)) return DEFAULT_SETTINGS.scanHost
  return host
}

function sanitizeBoundedInt(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
    ? value
    : fallback
}

function sanitizeStringList(value: unknown, limit: number, maxLength = 500): string[] {
  if (!Array.isArray(value)) return []
  const result: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const trimmed = item.trim()
    if (!trimmed || trimmed.length > maxLength || result.includes(trimmed)) continue
    result.push(trimmed)
    if (result.length >= limit) break
  }
  return result
}

function sanitizeSqliteDiscovery(value: unknown) {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  return {
    enabled: raw.enabled === true,
    roots: sanitizeStringList(raw.roots, 20),
    maxDepth: sanitizeBoundedInt(raw.maxDepth, 1, 8, DEFAULT_SETTINGS.sqliteDiscovery.maxDepth),
    maxFileSizeMb: sanitizeBoundedInt(
      raw.maxFileSizeMb,
      16,
      8192,
      DEFAULT_SETTINGS.sqliteDiscovery.maxFileSizeMb
    ),
    ignoreDirs: sanitizeStringList(raw.ignoreDirs, 50, 100),
    runOnStartup: raw.runOnStartup === true,
    runOnRescan: raw.runOnRescan === true
  }
}

function sanitizeOverrides(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const overrides: Record<string, string> = {}
  for (const [key, name] of Object.entries(value)) {
    if (typeof name !== 'string') continue
    const trimmedKey = key.trim()
    const trimmedName = name.trim().slice(0, 80)
    if (!trimmedKey || !trimmedName) continue
    overrides[trimmedKey] = trimmedName
    if (Object.keys(overrides).length >= 500) break
  }
  return overrides
}

/** 按自动项目键取显示名；没有覆盖时使用自动名。 */
export function resolveProjectName(
  key: string | undefined,
  autoName: string | undefined,
  overrides: Record<string, string>
): string | undefined {
  if (key && Object.prototype.hasOwnProperty.call(overrides, key)) return overrides[key]
  return autoName
}

/** 用默认值补齐并逐字段校验配置，非法字段回退到默认值。 */
export function sanitizeSettings(raw: unknown): AppSettings {
  const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    scanHost: sanitizeHost(value.scanHost),
    dbPorts: sanitizePorts(value.dbPorts, DEFAULT_SETTINGS.dbPorts),
    dbPortRanges: sanitizeRanges(value.dbPortRanges, DEFAULT_SETTINGS.dbPortRanges),
    webPortRanges: sanitizeRanges(value.webPortRanges, DEFAULT_SETTINGS.webPortRanges),
    redisDbs: sanitizeBoundedInt(value.redisDbs, 1, 64, DEFAULT_SETTINGS.redisDbs),
    webHistoryLimit: sanitizeBoundedInt(
      value.webHistoryLimit,
      1,
      500,
      DEFAULT_SETTINGS.webHistoryLimit
    ),
    projectOverrides: sanitizeOverrides(value.projectOverrides),
    sqliteDiscovery: sanitizeSqliteDiscovery(value.sqliteDiscovery)
  }
}
