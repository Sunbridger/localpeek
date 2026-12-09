export interface AnsiStyle {
  color?: string
  bold?: boolean
  dim?: boolean
}

export interface AnsiSpan {
  text: string
  style?: AnsiStyle
}

// CSI 序列与 OSC 序列；只解析 SGR（以 m 结尾）的颜色，其余控制序列直接丢弃
const CSI_PATTERN = '\u001b\\[[0-9;?]*[ -/]*[@-~]'
const OSC_PATTERN = '\u001b\\][^\u0007]*\u0007'
const CONTROL_PATTERN = new RegExp(`${CSI_PATTERN}|${OSC_PATTERN}`, 'g')

const BASIC_COLORS = ['#6b7280', '#dc5a5a', '#3fa66a', '#b7791f', '#4a7fd4', '#a35bc4', '#2f9b9b', '#c7c7c7']
const BRIGHT_COLORS = ['#9ca3af', '#f87171', '#4ade80', '#facc15', '#60a5fa', '#c084fc', '#2dd4bf', '#f3f4f6']

export function stripAnsiCodes(text: string): string {
  return text.replace(CONTROL_PATTERN, '')
}

function xterm256(value: number): string | undefined {
  if (!Number.isInteger(value) || value < 0 || value > 255) return undefined
  if (value < 8) return BASIC_COLORS[value]
  if (value < 16) return BRIGHT_COLORS[value - 8]
  if (value < 232) {
    const index = value - 16
    const steps = [0, 95, 135, 175, 215, 255]
    const r = steps[Math.floor(index / 36)]
    const g = steps[Math.floor((index % 36) / 6)]
    const b = steps[index % 6]
    return `rgb(${r}, ${g}, ${b})`
  }
  const gray = 8 + (value - 232) * 10
  return `rgb(${gray}, ${gray}, ${gray})`
}

function applySgr(style: AnsiStyle, params: string): AnsiStyle {
  const codes = params === '' ? [0] : params.split(';').map(Number)
  let next: AnsiStyle = { ...style }
  for (let index = 0; index < codes.length; index++) {
    const code = codes[index]
    if (code === 0) {
      next = {}
    } else if (code === 1) {
      next.bold = true
    } else if (code === 2) {
      next.dim = true
    } else if (code === 22) {
      next.bold = false
      next.dim = false
    } else if (code === 39) {
      delete next.color
    } else if (code >= 30 && code <= 37) {
      next.color = BASIC_COLORS[code - 30]
    } else if (code >= 90 && code <= 97) {
      next.color = BRIGHT_COLORS[code - 90]
    } else if (code === 38) {
      if (codes[index + 1] === 5) {
        next.color = xterm256(codes[index + 2]) ?? next.color
        index += 2
      } else if (codes[index + 1] === 2) {
        next.color = `rgb(${codes[index + 2]}, ${codes[index + 3]}, ${codes[index + 4]})`
        index += 4
      }
    } else if (code === 48) {
      // 背景色暂不渲染，跳过它的参数
      if (codes[index + 1] === 5) index += 2
      else if (codes[index + 1] === 2) index += 4
    }
  }
  return next
}

function hasStyle(style: AnsiStyle): boolean {
  return Boolean(style.color || style.bold || style.dim)
}

/** 把一行带 ANSI 颜色的日志拆成可渲染的文本片段。 */
export function parseAnsiLine(line: string): AnsiSpan[] {
  const spans: AnsiSpan[] = []
  const clean = line.replace(new RegExp(OSC_PATTERN, 'g'), '')
  const pattern = new RegExp(CSI_PATTERN, 'g')
  let style: AnsiStyle = {}
  let last = 0
  let match: RegExpExecArray | null
  while ((match = pattern.exec(clean))) {
    const text = clean.slice(last, match.index)
    if (text) spans.push({ text, style: hasStyle(style) ? { ...style } : undefined })
    if (match[0].endsWith('m')) {
      style = applySgr(style, match[0].slice(2, -1))
    }
    last = pattern.lastIndex
  }
  const rest = clean.slice(last)
  if (rest) spans.push({ text: rest, style: hasStyle(style) ? { ...style } : undefined })
  return spans
}
