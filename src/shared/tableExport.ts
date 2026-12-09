export type TableRow = Record<string, unknown>

export function cellText(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

/** 导出为带表头的 CSV（CRLF 换行，兼容 Excel）。 */
export function rowsToCsv(columns: readonly string[], rows: readonly TableRow[]): string {
  const lines = [columns.map(csvCell).join(',')]
  for (const row of rows) {
    lines.push(columns.map((column) => csvCell(cellText(row[column]))).join(','))
  }
  return lines.join('\r\n')
}

/** 导出为保持列顺序的 JSON 数组。 */
export function rowsToJson(columns: readonly string[], rows: readonly TableRow[]): string {
  const values = rows.map((row) => {
    const entry: Record<string, unknown> = {}
    for (const column of columns) entry[column] = row[column] ?? null
    return entry
  })
  return JSON.stringify(values, null, 2)
}

/** 复制到剪贴板用的 TSV，可直接粘贴进表格软件。 */
export function rowsToTsv(columns: readonly string[], rows: readonly TableRow[]): string {
  const lines = [columns.join('\t')]
  for (const row of rows) {
    lines.push(columns.map((column) => cellText(row[column]).replace(/\r?\n/g, ' ')).join('\t'))
  }
  return lines.join('\n')
}
