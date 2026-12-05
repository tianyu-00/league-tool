import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDebugLog } from './logger.js'

let dir
// Every log a test makes: its file writes are waited for before the folder is removed.
let made = []
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'debug-log-'))
  made = []
})
afterEach(async () => {
  await Promise.all(made.map((log) => log.flush()))
  await rm(dir, { recursive: true, force: true })
})

function setup(options = {}) {
  let on = options.on ?? true
  let time = 1000
  const log = createDebugLog({
    dir: join(dir, 'logs'),
    enabled: () => on,
    now: () => time++,
    ...options.log,
  })
  made.push(log)
  return { log, turn: (next) => (on = next) }
}

describe('the debug log', () => {
  it('records nothing at all while it is off: not in memory, not on disk', async () => {
    const t = setup({ on: false })
    t.log.record({ source: 'lcu', message: 'GET /x', data: { big: 'y' } })
    await t.log.flush()
    expect(t.log.entries()).toEqual([])
    await expect(readdir(join(dir, 'logs'))).rejects.toThrow() // not even the folder
  })

  it('keeps entries in order with ids, a time and redacted data, and writes one JSON line each', async () => {
    const t = setup()
    t.log.record({ source: 'lcu', message: 'GET /a', data: { token: 'secret', ok: 1 } })
    t.log.record({ source: 'auto', level: 'warn', message: 'skipped' })
    await t.log.flush()
    const entries = t.log.entries()
    expect(entries.map((e) => [e.id, e.source, e.level, e.message])).toEqual([
      [1, 'lcu', 'info', 'GET /a'],
      [2, 'auto', 'warn', 'skipped'],
    ])
    expect(entries[0].data).toEqual({ token: '[hidden]', ok: 1 })
    expect(entries[1]).not.toHaveProperty('data')
    const lines = (await readFile(join(dir, 'logs', 'debug.log'), 'utf8')).trim().split('\n')
    expect(lines.map((l) => JSON.parse(l).message)).toEqual(['GET /a', 'skipped'])
    expect(lines.join('')).not.toContain('secret')
  })

  it('records when forced even if it is off (the note as debug mode is switched off)', async () => {
    const t = setup({ on: false })
    t.log.record({ source: 'app', message: 'Debug mode is off' }, { force: true })
    expect(t.log.entries().map((e) => e.message)).toEqual(['Debug mode is off'])
  })

  it('keeps only the newest entries in memory', () => {
    const t = setup({ log: { ringSize: 3 } })
    for (let i = 1; i <= 5; i++) t.log.record({ source: 'app', message: `m${i}` })
    expect(t.log.entries().map((e) => e.message)).toEqual(['m3', 'm4', 'm5'])
  })

  it('tells listeners about new entries and about a clear, and clear empties the list only', async () => {
    const t = setup()
    const seen = []
    const cleared = vi.fn()
    t.log.onEntry((e) => seen.push(e.message))
    t.log.onClear(cleared)
    t.log.record({ source: 'app', message: 'one' })
    t.log.clear()
    expect(seen).toEqual(['one'])
    expect(cleared).toHaveBeenCalledTimes(1)
    expect(t.log.entries()).toEqual([])
    await t.log.flush()
    expect(await readFile(join(dir, 'logs', 'debug.log'), 'utf8')).toContain('one') // the file keeps it
  })

  it('rotates the file at its size, keeping a set number of files', async () => {
    const t = setup({ log: { maxFileBytes: 400, maxFiles: 3 } })
    for (let i = 0; i < 30; i++)
      t.log.record({ source: 'app', message: `line ${i} ${'z'.repeat(60)}` })
    await t.log.flush()
    const files = (await readdir(join(dir, 'logs'))).sort()
    expect(files).toEqual(['debug.1.log', 'debug.2.log', 'debug.log']) // never more than 3
    // the newest line is in the current file
    expect(await readFile(join(dir, 'logs', 'debug.log'), 'utf8')).toContain('line 29')
  })

  it('goes on in memory when the file cannot be written', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    // the "folder" is a file, so it cannot be made
    const t = setup({ log: { dir: join(dir, 'debug.log', 'inside') } })
    const { writeFile } = await import('node:fs/promises')
    await writeFile(join(dir, 'debug.log'), 'a file')
    t.log.record({ source: 'app', message: 'still here' })
    await t.log.flush()
    expect(t.log.entries().map((e) => e.message)).toEqual(['still here'])
    expect(warn).toHaveBeenCalledTimes(1)
    t.log.record({ source: 'app', message: 'again' })
    await t.log.flush()
    expect(warn).toHaveBeenCalledTimes(1) // said once
    warn.mockRestore()
  })
})
