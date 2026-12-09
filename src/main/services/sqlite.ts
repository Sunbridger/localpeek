import { Worker } from 'node:worker_threads'
import type {
  MysqlColumnInfo,
  MysqlIndexInfo,
  MysqlQueryInput,
  MysqlQueryResult,
  MysqlRunSqlInput,
  MysqlRunSqlResult,
  MysqlTableInfo
} from '../../shared/types'
import {
  buildSqliteReadOnlyQuery,
  buildWhereClause,
  escapeSqliteId,
  formatSql
} from '../sql'

/**
 * SQLite 是同步 API，放在独立 Worker 中执行，避免阻塞 Electron 主线程。
 * Worker 代码以字符串形式随主进程一起打包，无需额外构建入口。
 */
const WORKER_SOURCE = String.raw`
const { parentPort } = require('node:worker_threads')
const { DatabaseSync } = require('node:sqlite')
const databases = new Map()

function quote(name) {
  return '"' + String(name).replace(/"/g, '""') + '"'
}

function serializeValue(value) {
  if (typeof value === 'bigint') return value.toString()
  if (value instanceof Uint8Array) return '<BLOB ' + value.length + ' bytes>'
  return value
}

function serializeRow(row) {
  const result = {}
  for (const [key, value] of Object.entries(row)) result[key] = serializeValue(value)
  return result
}

function databaseFor(path) {
  let database = databases.get(path)
  if (!database) {
    database = new DatabaseSync(path, { readOnly: true })
    try { database.exec('PRAGMA busy_timeout = 3000') } catch (error) {}
    databases.set(path, database)
  }
  return database
}

parentPort.on('message', (message) => {
  const { id, op, path, sql, params, table } = message
  try {
    let result = null
    if (op === 'open') {
      databaseFor(path)
      result = true
    } else if (op === 'close') {
      const database = databases.get(path)
      if (database) database.close()
      databases.delete(path)
      result = true
    } else {
      const database = databaseFor(path)
      if (op === 'tables') {
        result = database
          .prepare("SELECT name, type FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name")
          .all()
          .map((row) => ({ name: String(row.name), type: String(row.type) }))
      } else if (op === 'columns') {
        result = database
          .prepare('PRAGMA table_info(' + quote(table) + ')')
          .all()
          .map((row) => ({
            name: String(row.name),
            type: String(row.type || ''),
            notnull: Number(row.notnull) || 0,
            defaultValue: row.dflt_value === undefined ? null : row.dflt_value,
            pk: Number(row.pk) || 0
          }))
      } else if (op === 'indexes') {
        result = database
          .prepare('PRAGMA index_list(' + quote(table) + ')')
          .all()
          .map((entry) => ({
            name: String(entry.name),
            unique: Number(entry.unique) === 1,
            columns: database
              .prepare('PRAGMA index_info(' + quote(entry.name) + ')')
              .all()
              .map((column) => String(column.name))
          }))
      } else if (op === 'query') {
        const statement = database.prepare(sql)
        const rows = params && params.length > 0 ? statement.all(...params) : statement.all()
        let columns = []
        try { columns = statement.columns().map((column) => String(column.name)) } catch (error) {}
        result = { columns, rows: rows.map(serializeRow) }
      }
    }
    parentPort.postMessage({ id, ok: true, result })
  } catch (error) {
    parentPort.postMessage({
      id,
      ok: false,
      error: error && error.message ? error.message : String(error)
    })
  }
})
`

type MessageResult = { id: number; ok: boolean; result?: unknown; error?: string }

interface Pending {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer: NodeJS.Timeout
}

class SqliteWorkerClient {
  private worker: Worker | null = null
  private sequence = 0
  private pending = new Map<number, Pending>()

  private ensureWorker(): Worker {
    if (this.worker) return this.worker
    const worker = new Worker(WORKER_SOURCE, { eval: true })
    worker.on('message', (message: MessageResult) => {
      const pending = this.pending.get(message.id)
      if (!pending) return
      clearTimeout(pending.timer)
      this.pending.delete(message.id)
      if (message.ok) pending.resolve(message.result)
      else pending.reject(new Error(message.error ?? 'SQLite 执行失败'))
    })
    worker.on('error', (error) => this.failAll(error instanceof Error ? error : new Error(String(error))))
    worker.on('exit', () => {
      if (this.worker === worker) this.worker = null
      this.failAll(new Error('SQLite worker 已退出'))
    })
    this.worker = worker
    return worker
  }

  private failAll(error: Error): void {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer)
      pending.reject(error)
    }
    this.pending.clear()
  }

  private terminate(): void {
    const worker = this.worker
    this.worker = null
    this.failAll(new Error('SQLite worker 已终止'))
    if (worker) void worker.terminate()
  }

  request<T>(
    op: string,
    payload: Record<string, unknown>,
    timeoutMs = 25_000
  ): Promise<T> {
    const worker = this.ensureWorker()
    const id = ++this.sequence
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        this.terminate()
        reject(new Error('SQLite 查询超时'))
      }, timeoutMs)
      this.pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
        timer
      })
      worker.postMessage({ id, op, ...payload })
    })
  }
}

const client = new SqliteWorkerClient()

export async function sqliteOpen(path: string): Promise<void> {
  await client.request('open', { path })
}

export async function sqliteClose(path: string): Promise<void> {
  try {
    await client.request('close', { path }, 3000)
  } catch {
    // 文件已删除或 worker 已退出
  }
}

export async function sqliteTables(path: string): Promise<MysqlTableInfo[]> {
  const rows = await client.request<Array<{ name: string; type: string }>>('tables', { path })
  return rows.map((row) => ({
    name: row.name,
    engine: row.type === 'view' ? 'view' : 'sqlite',
    rows: null,
    dataLength: null
  }))
}

export async function sqliteColumns(
  path: string,
  table: string
): Promise<MysqlColumnInfo[]> {
  const rows = await client.request<
    Array<{
      name: string
      type: string
      notnull: number
      defaultValue: unknown
      pk: number
    }>
  >('columns', { path, table })
  return rows.map((row) => ({
    name: row.name,
    type: row.type,
    nullable: row.notnull === 0,
    key: row.pk > 0 ? 'PRI' : '',
    defaultValue: row.defaultValue === null ? null : String(row.defaultValue),
    extra: row.pk > 0 ? 'primary key' : ''
  }))
}

export async function sqliteIndexes(
  path: string,
  table: string
): Promise<MysqlIndexInfo[]> {
  return client.request<MysqlIndexInfo[]>('indexes', { path, table })
}

interface RawQueryResult {
  columns: string[]
  rows: Record<string, unknown>[]
}

export async function sqliteQuery(
  path: string,
  input: MysqlQueryInput
): Promise<MysqlQueryResult> {
  const columns = await sqliteColumns(path, input.table)
  const keywordColumns = columns
    .filter((column) => /char|text|clob|blob/i.test(column.type))
    .slice(0, 12)
    .map((column) => column.name)

  const { clause, params } = buildWhereClause({
    where: input.where,
    keyword: input.keyword,
    keywordColumns
  })

  const orderColumn =
    input.orderBy && columns.some((column) => column.name === input.orderBy)
      ? input.orderBy
      : undefined
  const order = orderColumn
    ? ` ORDER BY ${escapeSqliteId(orderColumn)} ${input.orderDir === 'desc' ? 'DESC' : 'ASC'}`
    : ''

  const pageSize = Math.min(Math.max(Math.trunc(input.pageSize) || 100, 1), 500)
  const page = Math.max(Math.trunc(input.page) || 1, 1)
  const offset = (page - 1) * pageSize
  const from = escapeSqliteId(input.table)

  const dataSql = `SELECT * FROM ${from}${clause}${order} LIMIT ? OFFSET ?`
  const data = await client.request<RawQueryResult>('query', {
    path,
    sql: dataSql,
    params: [...params, pageSize, offset]
  })

  let total: number | null = null
  try {
    const count = await client.request<RawQueryResult>(
      'query',
      {
        path,
        sql: `SELECT COUNT(*) AS total FROM ${from}${clause}`,
        params
      },
      10_000
    )
    total = Number(count.rows[0]?.total ?? 0)
  } catch {
    total = null
  }

  return {
    columns: data.columns.length > 0 ? data.columns : columns.map((column) => column.name),
    rows: data.rows,
    total,
    sql: formatSql(dataSql, [...params, pageSize, offset])
  }
}

export async function sqliteRunSql(
  path: string,
  input: MysqlRunSqlInput
): Promise<MysqlRunSqlResult> {
  const sql = buildSqliteReadOnlyQuery(input.sql)
  const started = Date.now()
  const data = await client.request<RawQueryResult>('query', { path, sql })
  return {
    columns: data.columns.length > 0 ? data.columns : data.rows[0] ? Object.keys(data.rows[0]) : [],
    rows: data.rows,
    sql,
    truncated: data.rows.length >= 1000,
    elapsedMs: Date.now() - started
  }
}
