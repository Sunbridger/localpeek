import type { AppSettings } from './settings'
import type {
  UpdateCheckResult,
  UpdateDownloadResult,
  UpdateProgress
} from './update'

export type DbKind = 'redis' | 'mysql' | 'sqlite'

export type ThemeMode = 'system' | 'light' | 'dark'

export type InstanceStatus = 'ready' | 'needCredentials' | 'error' | 'checking'

export interface DockerInfo {
  id: string
  name: string
  image: string
  status: string
  ports: string
}

export interface InstanceMeta {
  id: string
  kind: DbKind
  host: string
  port: number
  /** SQLite 文件路径 */
  path?: string
  size?: number
  mtime?: number
  source: 'scan' | 'docker' | 'manual'
  label: string
  /** 监听者身份：本机进程 / SSH 端口转发 / Docker */
  via?: 'local' | 'ssh' | 'docker'
  container?: DockerInfo
  version?: string
  status: InstanceStatus
  error?: string
  username?: string
  manual?: boolean
}

export type WebAppRole = 'frontend' | 'backend' | 'web'

export interface WebProcessInfo {
  pid: number
  user: string
  command: string
  commandLine?: string
  cwd?: string
  killable: boolean
  killBlockedReason?: string
  /** ps 采样：CPU / 内存占用百分比与运行时长 */
  cpu?: number
  mem?: number
  uptime?: string
}

export interface WebAppInfo {
  port: number
  online: boolean
  pid?: number
  pids?: number[]
  processes?: WebProcessInfo[]
  user?: string
  command: string
  commandLine?: string
  /** 解析并应用用户覆盖后的项目名 */
  project?: string
  /** 自动识别出的项目名（不含重命名 / 合并覆盖） */
  projectAuto?: string
  /** 自动识别出的项目键，用于保存重命名 / 合并覆盖 */
  projectKey?: string
  /** 进程工作目录，用于一键重启 */
  cwd?: string
  url: string
  role: WebAppRole
  status?: number
  server?: string
  contentType?: string
  title?: string
  killable: boolean
  killBlockedReason?: string
  /** 离线记录是否具备重启条件（有历史命令与目录） */
  startable?: boolean
  /** 工作目录所在 git 仓库的当前分支 */
  gitBranch?: string
  /** 工作目录是否有未提交改动 */
  gitDirty?: boolean
  /** 从启动命令推断的框架名称 */
  framework?: string
  /** 主进程的 CPU / 内存百分比与运行时长 */
  cpu?: number
  mem?: number
  uptime?: string
  lastSeenAt?: number
}

/** 后台监听端口变化后推送给渲染层的数据。 */
export interface WebAppsChangedEvent {
  apps: WebAppInfo[]
  offline: WebAppInfo[]
  online: WebAppInfo[]
}

export interface WebActionResult {
  ok: boolean
  message: string
  webApps: WebAppInfo[]
}

export type WebLogSource = 'launch' | 'file' | 'unavailable'

export interface WebLogInfo {
  source: WebLogSource
  /** 可读取的日志文件路径；unavailable 时为空 */
  path?: string
  /** 不可读的原因 */
  reason?: string
  /** 最近 200 行快照 */
  lines: string[]
  online: boolean
}

export interface WebLogLinesEvent {
  port: number
  lines: string[]
}

export interface ScanResult {
  instances: InstanceMeta[]
  webApps: WebAppInfo[]
  scannedAt: number
  dockerAvailable: boolean
  probedPorts: number
  detectedPorts: number
}

export interface CredentialInput {
  instanceId: string
  username?: string
  password?: string
}

export interface ManualConnectionInput {
  kind: DbKind
  host: string
  port: number
  username?: string
  password?: string
  label?: string
}

export interface TestConnectionResult {
  ok: boolean
  version?: string
  error?: string
}

export interface MysqlTableInfo {
  name: string
  engine: string | null
  rows: number | null
  dataLength: number | null
}

export interface MysqlColumnInfo {
  name: string
  type: string
  nullable: boolean
  key: string
  defaultValue: string | null
  extra: string
}

export interface MysqlIndexInfo {
  name: string
  unique: boolean
  columns: string[]
}

export interface MysqlQueryInput {
  instanceId: string
  database: string
  table: string
  where?: string
  keyword?: string
  page: number
  pageSize: number
  orderBy?: string
  orderDir?: 'asc' | 'desc'
}

export interface MysqlQueryResult {
  columns: string[]
  rows: Record<string, unknown>[]
  total: number | null
  sql: string
}

export interface DockerContainerInfo {
  id: string
  name: string
  image: string
  /** running / exited / created / paused 等 */
  state: string
  status: string
  ports: string
  composeProject?: string
  composeService?: string
}

export interface DockerActionResult {
  ok: boolean
  message: string
  containers: DockerContainerInfo[]
}

export interface DockerLogLinesEvent {
  id: string
  lines: string[]
}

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

export interface MysqlRunSqlInput {
  instanceId: string
  database: string
  sql: string
}

export interface MysqlRunSqlResult {
  columns: string[]
  rows: Record<string, unknown>[]
  sql: string
  truncated: boolean
  elapsedMs: number
}

export type RedisPreviewKind = 'text' | 'json' | 'summary'

export interface RedisKeyInfo {
  key: string
  type: string
  ttl: number
  bytes: number | null
  /** string 的值预览（截断）或集合数量摘要 */
  preview?: string
  previewKind?: RedisPreviewKind
}

export interface RedisKeyPage {
  cursor: string
  keys: RedisKeyInfo[]
  done: boolean
}

export interface RedisKeyDetail {
  key: string
  type: string
  ttl: number
  total: number
  loaded: number
  truncated: boolean
  columns: string[]
  rows: Record<string, unknown>[]
  note?: string
  stringValue?: string
  stringLength?: number
  stringTruncated?: boolean
}

export interface RedisKeysInput {
  instanceId: string
  db: number
  cursor: string
  pattern?: string
}

export interface RedisKeyDetailInput {
  instanceId: string
  db: number
  key: string
}

export interface AppPaths {
  userData: string
  configFile: string
  logsDir: string
  version: string
}

export interface LocalPeekApi {
  scan: () => Promise<ScanResult>
  settings: () => Promise<AppSettings>
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>
  paths: () => Promise<AppPaths>
  updates: {
    check: () => Promise<UpdateCheckResult>
    download: () => Promise<UpdateDownloadResult>
    install: () => Promise<void>
    openDownloaded: () => Promise<void>
    onProgress: (callback: (progress: UpdateProgress) => void) => () => void
  }
  onNavigate: (callback: (port: number) => void) => () => void
  onOpenSettings: (callback: () => void) => () => void
  onOpenPalette: (callback: () => void) => () => void
  onScanResult: (callback: (result: ScanResult) => void) => () => void
  currentInstances: () => Promise<InstanceMeta[]>
  testConnection: (input: ManualConnectionInput) => Promise<TestConnectionResult>
  addManual: (input: ManualConnectionInput) => Promise<InstanceMeta>
  removeManual: (instanceId: string) => Promise<void>
  setCredentials: (input: CredentialInput) => Promise<InstanceMeta>
  mysql: {
    databases: (instanceId: string) => Promise<string[]>
    tables: (instanceId: string, database: string) => Promise<MysqlTableInfo[]>
    columns: (instanceId: string, database: string, table: string) => Promise<MysqlColumnInfo[]>
    indexes: (instanceId: string, database: string, table: string) => Promise<MysqlIndexInfo[]>
    query: (input: MysqlQueryInput) => Promise<MysqlQueryResult>
    runSql: (input: MysqlRunSqlInput) => Promise<MysqlRunSqlResult>
  }
  sqlite: {
    pick: () => Promise<string | null>
    pickDirectory: () => Promise<string | null>
    discover: () => Promise<SqliteScanResult>
    add: (path: string) => Promise<InstanceMeta>
    addMany: (paths: string[]) => Promise<InstanceMeta[]>
    remove: (instanceId: string) => Promise<void>
    tables: (instanceId: string) => Promise<MysqlTableInfo[]>
    columns: (instanceId: string, table: string) => Promise<MysqlColumnInfo[]>
    indexes: (instanceId: string, table: string) => Promise<MysqlIndexInfo[]>
    query: (input: MysqlQueryInput) => Promise<MysqlQueryResult>
    runSql: (input: MysqlRunSqlInput) => Promise<MysqlRunSqlResult>
  }
  redis: {
    selectDb: (instanceId: string, db: number) => Promise<void>
    keys: (input: RedisKeysInput) => Promise<RedisKeyPage>
    keyDetail: (input: RedisKeyDetailInput) => Promise<RedisKeyDetail>
  }
  web: {
    scan: () => Promise<WebAppInfo[]>
    metrics: () => Promise<WebAppInfo[]>
    kill: (port: number, pid: number) => Promise<WebActionResult>
    killMany: (items: Array<{ port: number; pid: number }>) => Promise<WebActionResult>
    start: (port: number) => Promise<WebActionResult>
    startMany: (ports: number[]) => Promise<WebActionResult>
    clearHistory: () => Promise<WebAppInfo[]>
    removePort: (port: number) => Promise<WebAppInfo[]>
    logInfo: (port: number) => Promise<WebLogInfo>
    followLog: (port: number) => Promise<WebLogInfo>
    unfollowLog: (port: number) => Promise<void>
    restartForLog: (port: number) => Promise<WebActionResult>
    onLogLines: (callback: (event: WebLogLinesEvent) => void) => () => void
    onAppsUpdated: (callback: (event: WebAppsChangedEvent) => void) => () => void
  }
  docker: {
    list: () => Promise<DockerContainerInfo[]>
    status: () => Promise<{ error: string | null }>
    action: (
      id: string,
      action: 'start' | 'stop' | 'restart'
    ) => Promise<DockerActionResult>
    followLogs: (id: string) => Promise<void>
    unfollowLogs: (id: string) => Promise<void>
    onLogLines: (callback: (event: DockerLogLinesEvent) => void) => () => void
  }
  openExternal: (url: string) => Promise<void>
  openTerminal: (path: string) => Promise<void>
  saveTextFile: (fileName: string, content: string) => Promise<string | null>
}
