import { describe, expect, it, vi } from 'vitest'
import { createTracedFetch } from './traced-fetch.js'

function setup({ on = true, answer } = {}) {
  const recorded = []
  const log = { isOn: () => on, record: (e) => recorded.push(e) }
  const base = vi.fn(async () => {
    if (answer instanceof Error) throw answer
    return answer ?? new Response('{"ok":true,"token":"abc"}', { status: 200 })
  })
  return { recorded, base, traced: createTracedFetch({ log, base, now: () => 0 }) }
}

describe('the traced fetch', () => {
  it('records the address, status and body of an exchange, and still hands the body on', async () => {
    const t = setup()
    const res = await t.traced('https://example.test/a?x=1', {
      headers: { Authorization: 'Bearer SECRET' },
    })
    expect(await res.json()).toEqual({ ok: true, token: 'abc' }) // the caller can still read it
    expect(t.recorded).toHaveLength(1)
    expect(t.recorded[0]).toMatchObject({
      source: 'remote',
      level: 'info',
      message: 'GET https://example.test/a?x=1 -> 200',
      data: { response: { ok: true, token: 'abc' } },
    })
    // the request headers (the login token) are never part of the entry
    expect(JSON.stringify(t.recorded)).not.toContain('SECRET')
  })

  it('marks a refusal as a warning, keeps text that is not JSON, and records a failure and rethrows', async () => {
    const refused = setup({ answer: new Response('RBAC: access denied', { status: 403 }) })
    await refused.traced('https://example.test/b')
    expect(refused.recorded[0]).toMatchObject({
      level: 'warn',
      message: expect.stringContaining('-> 403'),
    })
    expect(refused.recorded[0].data.response).toBe('RBAC: access denied')

    const down = setup({ answer: new Error('could not connect') })
    await expect(down.traced('https://example.test/c')).rejects.toThrow('could not connect')
    expect(down.recorded[0]).toMatchObject({
      level: 'warn',
      message: 'GET https://example.test/c failed',
    })
    expect(down.recorded[0].data.error).toBe('could not connect')
  })

  it('does nothing but the request while the log is off', async () => {
    const t = setup({ on: false })
    const res = await t.traced('https://example.test/d')
    expect(await res.json()).toMatchObject({ ok: true })
    expect(t.recorded).toEqual([])
    expect(t.base).toHaveBeenCalledTimes(1)
  })
})
