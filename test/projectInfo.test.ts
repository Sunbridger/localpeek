import { describe, expect, test } from 'vitest'
import { detectFramework } from '../src/main/projectInfo'

describe('detectFramework', () => {
  test('recognizes common frontend dev servers', () => {
    expect(detectFramework('/repo/node_modules/.bin/vite --port 5173')).toBe('Vite')
    expect(detectFramework('next-server (v15.1.0)')).toBe('Next.js')
    expect(detectFramework('node node_modules/react-scripts/scripts/start.js')).toBe('CRA')
  })

  test('recognizes common backend servers', () => {
    expect(detectFramework('/repo/venv/bin/uvicorn app.main:app')).toBe('FastAPI')
    expect(detectFramework('python manage.py runserver')).toBe('Django')
    expect(detectFramework('java -jar app.jar')).toBe('Spring')
    expect(detectFramework('go run ./cmd/server')).toBe('Go')
  })

  test('returns undefined for unknown commands', () => {
    expect(detectFramework('node server.js')).toBeUndefined()
    expect(detectFramework(undefined)).toBeUndefined()
  })
})
