import { describe, expect, test } from 'vitest'
import { buildReadOnlyQuery } from '../src/main/sql'

describe('buildReadOnlyQuery', () => {
  test('wraps a plain select with a row limit', () => {
    expect(buildReadOnlyQuery('SELECT * FROM users')).toBe(
      'SELECT * FROM (SELECT * FROM users) AS _localpeek_query LIMIT 1000'
    )
  })

  test('accepts WITH queries and strips a trailing semicolon', () => {
    const sql = buildReadOnlyQuery('WITH t AS (SELECT 1 AS n) SELECT * FROM t;')
    expect(sql).toContain('WITH t AS')
    expect(sql.endsWith('LIMIT 1000')).toBe(true)
  })

  test('allows keyword-like text inside strings', () => {
    expect(() => buildReadOnlyQuery("SELECT 'update' AS word")).not.toThrow()
  })

  test('rejects writes, multiple statements, locking and file IO', () => {
    expect(() => buildReadOnlyQuery('UPDATE users SET name = 1')).toThrow()
    expect(() => buildReadOnlyQuery('SELECT 1; DROP TABLE users')).toThrow()
    expect(() => buildReadOnlyQuery('SELECT * FROM users FOR UPDATE')).toThrow()
    expect(() => buildReadOnlyQuery("SELECT * FROM users INTO OUTFILE '/tmp/a'")).toThrow()
    expect(() => buildReadOnlyQuery('SELECT 1 /*!50000 INTO OUTFILE 1 */')).toThrow()
  })

  test('rejects empty input', () => {
    expect(() => buildReadOnlyQuery('   ')).toThrow()
  })
})

import { buildSqliteReadOnlyQuery } from '../src/main/sql'

describe('buildSqliteReadOnlyQuery', () => {
  test('wraps select and with queries', () => {
    expect(buildSqliteReadOnlyQuery('SELECT * FROM users')).toContain('LIMIT 1000')
    expect(() => buildSqliteReadOnlyQuery('WITH t AS (SELECT 1) SELECT * FROM t')).not.toThrow()
  })

  test('rejects writes, pragma, attach and multiple statements', () => {
    expect(() => buildSqliteReadOnlyQuery('DELETE FROM users')).toThrow()
    expect(() => buildSqliteReadOnlyQuery('PRAGMA writable_schema = 1')).toThrow()
    expect(() => buildSqliteReadOnlyQuery("ATTACH DATABASE '/tmp/a' AS a")).toThrow()
    expect(() => buildSqliteReadOnlyQuery('SELECT 1; DROP TABLE users')).toThrow()
  })
})
