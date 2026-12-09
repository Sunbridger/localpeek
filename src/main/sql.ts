export function escapeId(name: string): string {
  return '`' + name.replace(/`/g, '``') + '`'
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (m) => '\\' + m)
}

/** 去掉字符串、标识符与注释，只保留用于关键字校验的结构。 */
function stripLiterals(sql: string): string {
  return sql
    .replace(/'(?:[^'\\]|\\.|'')*'/g, "''")
    .replace(/"(?:[^"\\]|\\.|"")*"/g, '""')
    .replace(/`(?:[^`]|``)*`/g, '``')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\n]*/g, ' ')
    .replace(/#[^\n]*/g, ' ')
}

const READ_ONLY_FORBIDDEN =
  /\b(insert|update|delete|replace|drop|alter|truncate|create|grant|revoke|call|do|handler|load\s+data|into\s+(out|dump)file|load_file|benchmark|sleep|get_lock|release_lock|set|use|lock\s+in\s+share\s+mode|for\s+update)\b/i

/**
 * 校验单条只读查询，并包一层派生表限制返回行数。
 * 只允许 SELECT / WITH；拒绝多语句、会写文件或加锁的语法。
 */
export function buildReadOnlyQuery(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) throw new Error('SQL 不能为空')
  if (trimmed.length > 20_000) throw new Error('SQL 过长（最多 20000 字符）')
  if (trimmed.includes('/*!')) throw new Error('不允许使用 MySQL 版本注释')
  const sql = trimmed.replace(/;+\s*$/, '')
  if (sql.includes(';')) throw new Error('只允许执行单条查询')
  const normalized = stripLiterals(sql)
  if (!/^(select|with)\b/i.test(normalized)) {
    throw new Error('只允许 SELECT 或 WITH 只读查询')
  }
  if (READ_ONLY_FORBIDDEN.test(normalized)) {
    throw new Error('查询包含不允许的写操作或加锁语法')
  }
  return `SELECT * FROM (${sql}) AS _localpeek_query LIMIT 1000`
}

export function validateWhere(where?: string): string | undefined {
  const trimmed = where?.trim()
  if (!trimmed) return undefined
  if (trimmed.length > 2000) throw new Error('WHERE 条件过长（最多 2000 字符）')
  if (trimmed.includes(';')) throw new Error('WHERE 条件不允许包含分号')
  if (/--|\/\*|\*\/|#/.test(trimmed)) throw new Error('WHERE 条件不允许包含注释')
  if (/\b(into\s+(out|dump)file|load_file\s*\()/i.test(trimmed)) {
    throw new Error('WHERE 条件包含不支持的文件操作')
  }
  return trimmed
}

export interface WhereBuildInput {
  where?: string
  keyword?: string
  keywordColumns?: string[]
}

export interface WhereBuildResult {
  clause: string
  params: unknown[]
}

export function buildWhereClause(input: WhereBuildInput): WhereBuildResult {
  const parts: string[] = []
  const params: unknown[] = []

  const where = validateWhere(input.where)
  if (where) parts.push(`(${where})`)

  const keyword = input.keyword?.trim()
  const keywordColumns = input.keywordColumns ?? []
  if (keyword && keywordColumns.length > 0) {
    const like = `%${escapeLike(keyword)}%`
    parts.push(`(${keywordColumns.map((c) => `${escapeId(c)} LIKE ?`).join(' OR ')})`)
    for (const _ of keywordColumns) params.push(like)
  }

  return {
    clause: parts.length > 0 ? ` WHERE ${parts.join(' AND ')}` : '',
    params
  }
}

export function formatSql(sql: string, params: unknown[]): string {
  let index = 0
  return sql.replace(/\?/g, () => {
    const value = params[index++]
    if (value === null || value === undefined) return 'NULL'
    if (typeof value === 'number') return String(value)
    return `'${String(value).replace(/'/g, "''")}'`
  })
}


const SQLITE_FORBIDDEN =
  /\b(insert|update|delete|replace|drop|alter|create|attach|detach|vacuum|reindex|pragma|load_extension|writefile|readfile)\b/i

/** SQLite 只读查询：单条 SELECT / WITH，限制 1000 行。 */
export function buildSqliteReadOnlyQuery(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) throw new Error('SQL 不能为空')
  if (trimmed.length > 20_000) throw new Error('SQL 过长（最多 20000 字符）')
  const sql = trimmed.replace(/;+\s*$/, '')
  if (sql.includes(';')) throw new Error('只允许执行单条查询')
  const normalized = stripLiterals(sql)
  if (!/^(select|with)\b/i.test(normalized)) {
    throw new Error('只允许 SELECT 或 WITH 只读查询')
  }
  if (SQLITE_FORBIDDEN.test(normalized)) {
    throw new Error('查询包含不允许的写操作或危险语法')
  }
  return `SELECT * FROM (${sql}) AS _localpeek_query LIMIT 1000`
}

/** SQLite 标识符使用双引号。 */
export function escapeSqliteId(name: string): string {
  return '"' + name.replace(/"/g, '""') + '"'
}
