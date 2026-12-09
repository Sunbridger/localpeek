import { describe, expect, test } from 'vitest'
import { cellText, rowsToCsv, rowsToJson, rowsToTsv } from '../src/shared/tableExport'

const columns = ['id', 'name', 'meta']
const rows = [
  { id: 1, name: 'a,b', meta: { ok: true } },
  { id: 2, name: 'say "hi"', meta: null }
]

describe('cellText', () => {
  test('handles null, objects and primitives', () => {
    expect(cellText(null)).toBe('')
    expect(cellText(undefined)).toBe('')
    expect(cellText({ a: 1 })).toBe('{"a":1}')
    expect(cellText(0)).toBe('0')
    expect(cellText(false)).toBe('false')
  })
})

describe('rowsToCsv', () => {
  test('quotes commas and double quotes and uses CRLF', () => {
    const csv = rowsToCsv(columns, rows)
    expect(csv.split('\r\n')).toEqual([
      'id,name,meta',
      '1,"a,b","{""ok"":true}"',
      '2,"say ""hi""",'
    ])
  })
})

describe('rowsToJson', () => {
  test('keeps column order and nulls missing values', () => {
    expect(JSON.parse(rowsToJson(columns, rows))).toEqual([
      { id: 1, name: 'a,b', meta: { ok: true } },
      { id: 2, name: 'say "hi"', meta: null }
    ])
  })
})

describe('rowsToTsv', () => {
  test('flattens newlines and separates columns with tabs', () => {
    const tsv = rowsToTsv(['a', 'b'], [{ a: 'x\ny', b: 1 }])
    expect(tsv).toBe('a\tb\nx y\t1')
  })
})
