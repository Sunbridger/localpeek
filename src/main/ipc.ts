import { app, dialog, ipcMain, shell } from 'electron'
import { execFile } from 'node:child_process'
import { existsSync, statSync, writeFileSync } from 'node:fs'
import { basename, isAbsolute, join } from 'node:path'
import { promisify } from 'node:util'
import type { AppSettings } from '../shared/settings'
import type {
  CredentialInput,
  DockerLogLinesEvent,
  ManualConnectionInput,
  MysqlQueryInput,
  MysqlRunSqlInput,
  RedisKeyDetailInput,
  RedisKeysInput,
  WebLogLinesEvent
} from '../shared/types'
import type { DbManager } from './manager'
import {
  checkForUpdate,
  downloadUpdate,
  installUpdate,
  openDownloadedUpdate
} from './updater'

const execFileAsync = promisify(execFile)

export function registerIpc(manager: DbManager): void {
  const logSubscriptions = new Map<number, Map<number, (lines: string[]) => void>>()
  const dockerLogSubscriptions = new Map<number, Map<string, (lines: string[]) => void>>()

  const cleanupSubscriptions = (webContentsId: number): void => {
    const map = logSubscriptions.get(webContentsId)
    if (!map) return
    for (const [port, listener] of map) manager.unsubscribeWebLog(port, listener)
    logSubscriptions.delete(webContentsId)
  }

  ipcMain.handle('localpeek:scan', () => manager.scan())
  ipcMain.handle('localpeek:settings', () => manager.currentSettings())
  ipcMain.handle('localpeek:settings:update', (_event, patch: Partial<AppSettings>) =>
    manager.updateSettings(patch)
  )
  ipcMain.handle('localpeek:paths', () => manager.paths())
  ipcMain.handle('localpeek:update:check', () => checkForUpdate())
  ipcMain.handle('localpeek:update:download', (event) =>
    downloadUpdate((progress) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('localpeek:update:progress', progress)
      }
    })
  )
  ipcMain.handle('localpeek:update:install', () => installUpdate())
  ipcMain.handle('localpeek:update:open', () => openDownloadedUpdate())
  ipcMain.handle('localpeek:instances', () => manager.currentInstances())
  ipcMain.handle('localpeek:testConnection', (_event, input: ManualConnectionInput) =>
    manager.testConnection(input)
  )
  ipcMain.handle('localpeek:addManual', (_event, input: ManualConnectionInput) =>
    manager.addManual(input)
  )
  ipcMain.handle('localpeek:removeManual', (_event, instanceId: string) =>
    manager.removeManual(instanceId)
  )
  ipcMain.handle('localpeek:setCredentials', (_event, input: CredentialInput) =>
    manager.setCredentials(input)
  )

  ipcMain.handle('localpeek:mysql:databases', (_event, instanceId: string) =>
    manager.mysqlDatabases(instanceId)
  )
  ipcMain.handle('localpeek:mysql:tables', (_event, instanceId: string, database: string) =>
    manager.mysqlTables(instanceId, database)
  )
  ipcMain.handle(
    'localpeek:mysql:columns',
    (_event, instanceId: string, database: string, table: string) =>
      manager.mysqlColumns(instanceId, database, table)
  )
  ipcMain.handle(
    'localpeek:mysql:indexes',
    (_event, instanceId: string, database: string, table: string) =>
      manager.mysqlIndexes(instanceId, database, table)
  )
  ipcMain.handle('localpeek:mysql:query', (_event, input: MysqlQueryInput) =>
    manager.mysqlQuery(input)
  )
  ipcMain.handle('localpeek:mysql:runSql', (_event, input: MysqlRunSqlInput) =>
    manager.mysqlRunSql(input)
  )

  ipcMain.handle('localpeek:sqlite:pick', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [
        { name: 'SQLite', extensions: ['db', 'sqlite', 'sqlite3', 'db3'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    })
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })
  ipcMain.handle('localpeek:sqlite:pickDirectory', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })
  ipcMain.handle('localpeek:sqlite:discover', () => manager.discoverSqlite())
  ipcMain.handle('localpeek:sqlite:addMany', (_event, paths: string[]) =>
    manager.addSqliteFiles(paths)
  )
  ipcMain.handle('localpeek:sqlite:add', (_event, path: string) =>
    manager.addSqliteFile(path)
  )
  ipcMain.handle('localpeek:sqlite:remove', (_event, instanceId: string) =>
    manager.removeSqliteFile(instanceId)
  )
  ipcMain.handle('localpeek:sqlite:tables', (_event, instanceId: string) =>
    manager.sqliteTables(instanceId)
  )
  ipcMain.handle(
    'localpeek:sqlite:columns',
    (_event, instanceId: string, table: string) =>
      manager.sqliteColumns(instanceId, table)
  )
  ipcMain.handle(
    'localpeek:sqlite:indexes',
    (_event, instanceId: string, table: string) =>
      manager.sqliteIndexes(instanceId, table)
  )
  ipcMain.handle('localpeek:sqlite:query', (_event, input: MysqlQueryInput) =>
    manager.sqliteQuery(input)
  )
  ipcMain.handle('localpeek:sqlite:runSql', (_event, input: MysqlRunSqlInput) =>
    manager.sqliteRunSql(input)
  )

  ipcMain.handle('localpeek:redis:selectDb', (_event, instanceId: string, db: number) =>
    manager.redisSelectDb(instanceId, db)
  )
  ipcMain.handle('localpeek:redis:keys', (_event, input: RedisKeysInput) => manager.redisKeys(input))
  ipcMain.handle('localpeek:redis:keyDetail', (_event, input: RedisKeyDetailInput) =>
    manager.redisKeyDetail(input)
  )

  ipcMain.handle('localpeek:web:scan', () => manager.scanWeb())
  ipcMain.handle('localpeek:web:metrics', () => manager.scanWebMetrics())
  ipcMain.handle('localpeek:web:kill', (_event, port: number, pid: number) =>
    manager.killWebProcess(port, pid)
  )
  ipcMain.handle('localpeek:web:start', (_event, port: number) => manager.startWebProcess(port))
  ipcMain.handle(
    'localpeek:web:killMany',
    (_event, items: Array<{ port: number; pid: number }>) => manager.killWebProcesses(items)
  )
  ipcMain.handle('localpeek:web:startMany', (_event, ports: number[]) =>
    manager.startWebProcesses(ports)
  )
  ipcMain.handle('localpeek:web:clearHistory', () => manager.clearWebHistory())
  ipcMain.handle('localpeek:web:removePort', (_event, port: number) => manager.removeWebPort(port))
  ipcMain.handle('localpeek:web:logInfo', (_event, port: number) => manager.webLogInfo(port))
  ipcMain.handle('localpeek:web:logFollow', (event, port: number) => {
    const sender = event.sender
    const senderId = sender.id
    let map = logSubscriptions.get(senderId)
    if (!map) {
      map = new Map()
      logSubscriptions.set(senderId, map)
      sender.once('destroyed', () => cleanupSubscriptions(senderId))
    }
    const previous = map.get(port)
    if (previous) manager.unsubscribeWebLog(port, previous)

    const listener = (lines: string[]): void => {
      if (sender.isDestroyed()) return
      const payload: WebLogLinesEvent = { port, lines }
      sender.send('localpeek:web:logLines', payload)
    }
    map.set(port, listener)
    return manager.subscribeWebLog(port, listener)
  })
  ipcMain.handle('localpeek:web:logUnfollow', (event, port: number) => {
    const map = logSubscriptions.get(event.sender.id)
    const listener = map?.get(port)
    if (!listener) return
    manager.unsubscribeWebLog(port, listener)
    map?.delete(port)
  })
  ipcMain.handle('localpeek:web:restartForLog', (_event, port: number) =>
    manager.restartWebProcess(port)
  )
  ipcMain.handle('localpeek:docker:list', () => manager.dockerContainers())
  ipcMain.handle('localpeek:docker:status', () => manager.dockerStatus())
  ipcMain.handle(
    'localpeek:docker:action',
    (_event, id: string, action: 'start' | 'stop' | 'restart') =>
      manager.dockerAction(id, action)
  )
  ipcMain.handle('localpeek:docker:logFollow', (event, id: string) => {
    const sender = event.sender
    const senderId = sender.id
    let map = dockerLogSubscriptions.get(senderId)
    if (!map) {
      map = new Map()
      dockerLogSubscriptions.set(senderId, map)
      sender.once('destroyed', () => {
        const current = dockerLogSubscriptions.get(senderId)
        if (!current) return
        for (const [containerId, listener] of current) {
          manager.unfollowDockerLogs(containerId, listener)
        }
        dockerLogSubscriptions.delete(senderId)
      })
    }
    const previous = map.get(id)
    if (previous) manager.unfollowDockerLogs(id, previous)
    const listener = (lines: string[]): void => {
      if (sender.isDestroyed()) return
      const payload: DockerLogLinesEvent = { id, lines }
      sender.send('localpeek:docker:logLines', payload)
    }
    map.set(id, listener)
    manager.followDockerLogs(id, listener)
  })
  ipcMain.handle('localpeek:docker:logUnfollow', (event, id: string) => {
    const map = dockerLogSubscriptions.get(event.sender.id)
    const listener = map?.get(id)
    if (!listener) return
    manager.unfollowDockerLogs(id, listener)
    map?.delete(id)
  })

  ipcMain.handle('localpeek:openExternal', async (_event, url: string) => {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) {
      throw new Error('仅允许打开 http(s) 链接')
    }
    await shell.openExternal(url)
  })
  ipcMain.handle('localpeek:openTerminal', async (_event, path: string) => {
    if (
      typeof path !== 'string' ||
      !isAbsolute(path) ||
      !existsSync(path) ||
      !statSync(path).isDirectory()
    ) {
      throw new Error('目录不存在或不可访问')
    }
    if (process.platform === 'darwin') {
      await execFileAsync('open', ['-a', 'Terminal', path], { timeout: 5000 })
    } else {
      const error = await shell.openPath(path)
      if (error) throw new Error(error)
    }
  })
  ipcMain.handle(
    'localpeek:saveTextFile',
    async (_event, fileName: string, content: string) => {
      if (typeof fileName !== 'string' || typeof content !== 'string') {
        throw new Error('参数不合法')
      }
      const safeName =
        basename(fileName)
          .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
          .slice(0, 120) || 'localpeek.txt'
      const extension = safeName.includes('.') ? safeName.split('.').pop() ?? '' : ''
      const { canceled, filePath } = await dialog.showSaveDialog({
        defaultPath: join(app.getPath('downloads'), safeName),
        filters: extension
          ? [{ name: extension.toUpperCase(), extensions: [extension] }]
          : undefined
      })
      if (canceled || !filePath) return null
      writeFileSync(filePath, content, 'utf8')
      return filePath
    }
  )
}
