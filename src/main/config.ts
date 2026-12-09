import { app, safeStorage } from 'electron'
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync
} from 'node:fs'
import { dirname, join } from 'node:path'
import { CONFIG_FILE_NAME } from '../shared/appInfo'
import {
  DEFAULT_SETTINGS,
  sanitizeSettings,
  type AppSettings
} from '../shared/settings'
import type { DbKind, WebAppRole } from '../shared/types'

export interface StoredCredential {
  username?: string
  password?: string
}

export interface StoredManualConnection {
  kind: DbKind
  host: string
  port: number
  label?: string
}

export interface StoredWebHistoryEntry {
  port: number
  role: WebAppRole
  title?: string
  command: string
  commandLine: string
  project?: string
  projectAuto?: string
  projectKey?: string
  cwd?: string
  lastSeenAt: number
}

export interface PersistedConfig {
  version: 2
  manual: StoredManualConnection[]
  credentials: Record<string, StoredCredential>
  webHistory: StoredWebHistoryEntry[]
  sqliteFiles: string[]
  settings: AppSettings
}

let cache: PersistedConfig | null = null

const SECRET_PREFIX = 'enc:v1:'

/** 用系统钥匙串加密凭据；不可用时保持明文，避免写入不可恢复的数据。 */
function encryptSecret(value: string): string {
  if (!value || value.startsWith(SECRET_PREFIX)) return value
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return `${SECRET_PREFIX}${safeStorage.encryptString(value).toString('base64')}`
    }
  } catch {
    // 钥匙串尚未就绪时退化为明文
  }
  return value
}

function decryptSecret(value: string): string {
  if (!value.startsWith(SECRET_PREFIX)) return value
  try {
    const encrypted = Buffer.from(value.slice(SECRET_PREFIX.length), 'base64')
    return safeStorage.decryptString(encrypted)
  } catch {
    return ''
  }
}

function decryptCredentials(
  credentials: Record<string, StoredCredential>
): Record<string, StoredCredential> {
  const result: Record<string, StoredCredential> = {}
  for (const [id, credential] of Object.entries(credentials)) {
    result[id] = {
      ...credential,
      password:
        typeof credential.password === 'string'
          ? decryptSecret(credential.password)
          : credential.password
    }
  }
  return result
}

function encryptCredentials(
  credentials: Record<string, StoredCredential>
): Record<string, StoredCredential> {
  const result: Record<string, StoredCredential> = {}
  for (const [id, credential] of Object.entries(credentials)) {
    result[id] = {
      ...credential,
      password:
        typeof credential.password === 'string'
          ? encryptSecret(credential.password)
          : credential.password
    }
  }
  return result
}

export function configPath(): string {
  return join(app.getPath('userData'), CONFIG_FILE_NAME)
}

function emptyConfig(): PersistedConfig {
  return {
    version: 2,
    manual: [],
    credentials: {},
    webHistory: [],
    sqliteFiles: [],
    settings: sanitizeSettings(DEFAULT_SETTINGS)
  }
}

/**
 * 旧版本 userData 目录（localdb / LocalDB）或开发期 Electron 目录中的配置，
 * 在首次启动时复制到新位置；失败不影响启动。
 */
function migrateLegacyData(): void {
  if (existsSync(configPath())) return
  const appData = app.getPath('appData')
  for (const name of ['localdb', 'LocalDB', 'Electron']) {
    const legacyDir = join(appData, name)
    const legacyConfig = join(legacyDir, 'localdb-config.json')
    if (!existsSync(legacyConfig)) continue
    try {
      mkdirSync(dirname(configPath()), { recursive: true })
      copyFileSync(legacyConfig, configPath())
      const legacyLogs = join(legacyDir, 'logs')
      if (existsSync(legacyLogs)) {
        cpSync(legacyLogs, join(app.getPath('userData'), 'logs'), {
          recursive: true,
          force: false,
          errorOnExist: false
        })
      }
      // 让渲染层的 localStorage 迁移（localdb.* -> localpeek.*）有旧数据可读
      const legacyStorage = join(legacyDir, 'Local Storage')
      if (existsSync(legacyStorage)) {
        cpSync(legacyStorage, join(app.getPath('userData'), 'Local Storage'), {
          recursive: true,
          force: false,
          errorOnExist: false
        })
      }
    } catch (error) {
      console.error('[LocalPeek] 迁移旧配置失败', error)
    }
    return
  }
}

export function loadConfig(): PersistedConfig {
  if (cache) return cache
  migrateLegacyData()
  try {
    const raw = JSON.parse(readFileSync(configPath(), 'utf8')) as Partial<PersistedConfig>
    cache = {
      version: 2,
      manual: Array.isArray(raw.manual) ? raw.manual : [],
      credentials: decryptCredentials(
        raw.credentials && typeof raw.credentials === 'object' ? raw.credentials : {}
      ),
      webHistory: Array.isArray(raw.webHistory) ? raw.webHistory : [],
      sqliteFiles: Array.isArray(raw.sqliteFiles)
        ? raw.sqliteFiles.filter((item): item is string => typeof item === 'string').slice(0, 200)
        : [],
      settings: sanitizeSettings(raw.settings)
    }
  } catch {
    cache = emptyConfig()
  }
  return cache
}

export function saveConfig(): void {
  if (!cache) return
  try {
    const persisted: PersistedConfig = {
      ...cache,
      credentials: encryptCredentials(cache.credentials)
    }
    writeFileSync(configPath(), JSON.stringify(persisted, null, 2), { mode: 0o600 })
  } catch (error) {
    console.error('[LocalPeek] 保存配置失败', error)
  }
}

export function rememberCredential(instanceId: string, credential: StoredCredential): void {
  const config = loadConfig()
  config.credentials[instanceId] = credential
  saveConfig()
}
