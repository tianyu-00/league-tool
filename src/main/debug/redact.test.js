import { describe, expect, it } from 'vitest'
import { MAX_DATA_CHARS, hideForPath, prepare, redact } from './redact.js'

describe('redact', () => {
  it('hides credentials by key wherever they sit, and keeps names and ids', () => {
    const out = redact({
      gameName: 'Ero CraZe',
      puuid: 'abc-123',
      accessToken: 'secret-a',
      session: { idToken: 'secret-b', summonerId: 42 },
      list: [{ password: 'secret-c', name: 'x' }],
      mucJwtDto: { jwt: 'secret-d', domain: 'lol-champ-select' },
      multiUserChatPassword: 'secret-e',
      Authorization: 'Basic abc',
      Cookie: 'sid=1',
    })
    expect(out).toEqual({
      gameName: 'Ero CraZe',
      puuid: 'abc-123',
      accessToken: '[hidden]',
      session: { idToken: '[hidden]', summonerId: 42 },
      list: [{ password: '[hidden]', name: 'x' }],
      mucJwtDto: '[hidden]',
      multiUserChatPassword: '[hidden]',
      Authorization: '[hidden]',
      Cookie: '[hidden]',
    })
    expect(JSON.stringify(out)).not.toMatch(/secret-/)
  })

  it('hides a token written out as text, with no key around it', () => {
    const jwt =
      'eyJraWQiOiJzMSIsImFsZyI6IlJTMjU2In0.eyJzY3AiOiJMT0wiLCJzdWIiOiJ4In0.c2lnbmF0dXJlLXRleHQ'
    // the whole payload of an event can be the bare token
    expect(redact(jwt)).toBe('[hidden]')
    // or it sits inside a longer text or a list
    expect(redact(`session ${jwt} ready`)).toBe('session [hidden] ready')
    expect(redact({ note: ['a', jwt] })).toEqual({ note: ['a', '[hidden]'] })
    expect(redact('Authorization: Bearer abcdefghijklmnop12345')).toBe(
      'Authorization: Bearer [hidden]',
    )
    // a Gemini API key, bare or under a key name, never reaches the log
    expect(redact('key AIzaSyA1234567890abcdefghijKLMNOP_-x ok')).toBe('key [hidden] ok')
    expect(redact({ aiApiKey: 'AIzaSyA1234567890abcdefghijKLMNOP_-x' })).toEqual({
      aiApiKey: '[hidden]',
    })
    // ordinary text that merely starts like one is left alone
    expect(redact('eyJ')).toBe('eyJ')
    expect(redact('Bearer')).toBe('Bearer')
  })

  it('shortens long strings and arrays, and stops at a depth', () => {
    const long = 'x'.repeat(5000)
    expect(redact(long)).toMatch(/^x{2000}… \(\+3000 characters\)$/)
    const items = redact(Array.from({ length: 300 }, (_, i) => i))
    expect(items).toHaveLength(201)
    expect(items[200]).toBe('… (+100 more)')
    let deep = { v: 1 }
    for (let i = 0; i < 12; i++) deep = { inner: deep }
    expect(JSON.stringify(redact(deep))).toContain('[too deep]')
  })

  it('copes with errors, buffers, functions and empties', () => {
    expect(redact(new Error('boom'))).toEqual({ name: 'Error', message: 'boom' })
    expect(redact(Buffer.from('abcd'))).toBe('[4 bytes]')
    expect(redact(() => 1)).toBe('[function]')
    expect(redact(null)).toBeNull()
    expect(redact(undefined)).toBeUndefined()
    expect(redact(7)).toBe(7)
  })

  it('does not change what it was given', () => {
    const input = { token: 'a', nested: { x: 1 } }
    redact(input)
    expect(input).toEqual({ token: 'a', nested: { x: 1 } })
  })
})

describe('hideForPath', () => {
  it('hides the data of an address that serves credentials, and keeps the rest', () => {
    expect(hideForPath('/lol-league-session/v1/league-session-token', 'eyJ...')).toBe('[hidden]')
    expect(hideForPath('/entitlements/v1/token', { accessToken: 'x' })).toBe('[hidden]')
    expect(hideForPath('/lol-login/v1/session/password', { a: 1 })).toBe('[hidden]')
    expect(hideForPath('/lol-gameflow/v1/gameflow-phase', 'Lobby')).toBe('Lobby')
    expect(hideForPath('/lol-champ-select/v1/session', { a: 1 })).toEqual({ a: 1 })
    expect(hideForPath('/entitlements/v1/token', undefined)).toBeUndefined() // nothing to hide
  })
})

describe('prepare', () => {
  it('keeps small data (redacted) and nothing for no data', () => {
    expect(prepare(undefined)).toBeUndefined()
    expect(prepare({ a: 1, token: 'x' })).toEqual({ a: 1, token: '[hidden]' })
  })

  it('cuts data whose JSON is too long, and says how long it was', () => {
    const big = { rows: Array.from({ length: 200 }, () => 'y'.repeat(1900)) }
    const out = prepare(big)
    expect(out).toMatchObject({ truncated: true })
    expect(out.preview).toHaveLength(MAX_DATA_CHARS)
    expect(out.size).toBeGreaterThan(MAX_DATA_CHARS)
  })
})
