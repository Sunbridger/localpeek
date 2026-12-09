import type { LocalPeekApi } from '../../shared/types'
import { cleanError } from './utils'

function wrap<A extends unknown[], R>(fn: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  return async (...args: A): Promise<R> => {
    try {
      return await fn(...args)
    } catch (error) {
      throw new Error(cleanError(error))
    }
  }
}

const raw = window.localpeek

export const api: LocalPeekApi = {
  scan: wrap(raw.scan),
  settings: wrap(raw.settings),
  updateSettings: wrap(raw.updateSettings),
  paths: wrap(raw.paths),
  updates: {
    check: wrap(raw.updates.check),
    download: wrap(raw.updates.download),
    install: wrap(raw.updates.install),
    openDownloaded: wrap(raw.updates.openDownloaded),
    onProgress: raw.updates.onProgress
  },
  onNavigate: raw.onNavigate,
  onOpenSettings: raw.onOpenSettings,
  onOpenPalette: raw.onOpenPalette,
  onScanResult: raw.onScanResult,
  currentInstances: wrap(raw.currentInstances),
  testConnection: wrap(raw.testConnection),
  addManual: wrap(raw.addManual),
  removeManual: wrap(raw.removeManual),
  setCredentials: wrap(raw.setCredentials),
  mysql: {
    databases: wrap(raw.mysql.databases),
    tables: wrap(raw.mysql.tables),
    columns: wrap(raw.mysql.columns),
    indexes: wrap(raw.mysql.indexes),
    query: wrap(raw.mysql.query),
    runSql: wrap(raw.mysql.runSql)
  },
  sqlite: {
    pick: wrap(raw.sqlite.pick),
    pickDirectory: wrap(raw.sqlite.pickDirectory),
    discover: wrap(raw.sqlite.discover),
    add: wrap(raw.sqlite.add),
    addMany: wrap(raw.sqlite.addMany),
    remove: wrap(raw.sqlite.remove),
    tables: wrap(raw.sqlite.tables),
    columns: wrap(raw.sqlite.columns),
    indexes: wrap(raw.sqlite.indexes),
    query: wrap(raw.sqlite.query),
    runSql: wrap(raw.sqlite.runSql)
  },
  redis: {
    selectDb: wrap(raw.redis.selectDb),
    keys: wrap(raw.redis.keys),
    keyDetail: wrap(raw.redis.keyDetail)
  },
  web: {
    scan: wrap(raw.web.scan),
    metrics: wrap(raw.web.metrics),
    kill: wrap(raw.web.kill),
    killMany: wrap(raw.web.killMany),
    start: wrap(raw.web.start),
    startMany: wrap(raw.web.startMany),
    clearHistory: wrap(raw.web.clearHistory),
    removePort: wrap(raw.web.removePort),
    logInfo: wrap(raw.web.logInfo),
    followLog: wrap(raw.web.followLog),
    unfollowLog: wrap(raw.web.unfollowLog),
    restartForLog: wrap(raw.web.restartForLog),
    onLogLines: raw.web.onLogLines,
    onAppsUpdated: raw.web.onAppsUpdated
  },
  docker: {
    list: wrap(raw.docker.list),
    status: wrap(raw.docker.status),
    action: wrap(raw.docker.action),
    followLogs: wrap(raw.docker.followLogs),
    unfollowLogs: wrap(raw.docker.unfollowLogs),
    onLogLines: raw.docker.onLogLines
  },
  openExternal: wrap(raw.openExternal),
  openTerminal: wrap(raw.openTerminal),
  saveTextFile: wrap(raw.saveTextFile)
}
