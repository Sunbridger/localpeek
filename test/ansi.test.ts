import { describe, expect, test } from 'vitest'
import { parseAnsiLine, stripAnsiCodes } from '../src/shared/ansi'

describe('stripAnsiCodes', () => {
  test('removes CSI and OSC sequences', () => {
    expect(stripAnsiCodes('\u001b[32mOK\u001b[0m \u001b]0;title\u0007done')).toBe('OK done')
  })
})

describe('parseAnsiLine', () => {
  test('splits text by color and resets', () => {
    const spans = parseAnsiLine('\u001b[31mred\u001b[0m plain')
    expect(spans).toEqual([
      { text: 'red', style: { color: '#dc5a5a' } },
      { text: ' plain', style: undefined }
    ])
  })

  test('supports bold and 256-color foregrounds', () => {
    const spans = parseAnsiLine('\u001b[1;38;5;196mhot\u001b[22;39m cold')
    expect(spans[0]).toEqual({ text: 'hot', style: { bold: true, color: 'rgb(255, 0, 0)' } })
    expect(spans[1]?.text).toBe(' cold')
  })

  test('drops unsupported control sequences', () => {
    const spans = parseAnsiLine('a\u001b[2Kb')
    expect(spans.map((span) => span.text).join('')).toBe('ab')
  })
})
