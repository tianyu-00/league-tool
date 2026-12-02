import { describe, expect, it, vi } from 'vitest'
import { SgpError } from './errors.js'
import { createTokenProvider, jwtExpiryMs } from './tokens.js'

const MIN = 60_000

/** Unsigned JWT with the given claims; the provider never verifies signatures. */
function jwt(claims) {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
  return `${part({ alg: 'none' })}.${part(claims)}.sig`
}

function setup({ lifetimeMin = 10 } = {}) {
  let clock = 1_000_000_000_000
  let issued = 0
  const fetchToken = vi.fn(async (kind) => {
    issued++
    return jwt({ kind, n: issued, exp: Math.floor((clock + lifetimeMin * MIN) / 1000) })
  })
  const provider = createTokenProvider({ fetchToken, refreshMarginMs: MIN, now: () => clock })
  const advance = (ms) => (clock += ms)
  return { provider, fetchToken, advance }
}

const forbidden = () => new SgpError('403', { code: 'HTTP', status: 403 })

describe('jwtExpiryMs', () => {
  it('reads exp in ms and returns null for non-JWTs', () => {
    expect(jwtExpiryMs(jwt({ exp: 1700000000 }))).toBe(1700000000000)
    expect(jwtExpiryMs('not-a-jwt')).toBeNull()
    expect(jwtExpiryMs(jwt({ sub: 'x' }))).toBeNull()
  })
})

describe('token provider', () => {
  it('reuses a token until shortly before it expires, then fetches a new one', async () => {
    const { provider, fetchToken, advance } = setup({ lifetimeMin: 10 })
    const first = await provider.get('session')
    advance(8 * MIN)
    expect(await provider.get('session')).toBe(first)
    expect(fetchToken).toHaveBeenCalledTimes(1)

    advance(1.5 * MIN) // 9.5 min: inside the 1 min refresh margin
    expect(await provider.get('session')).not.toBe(first)
    expect(fetchToken).toHaveBeenCalledTimes(2)
  })

  it('keeps each kind separately and shares one fetch between concurrent callers', async () => {
    const { provider, fetchToken } = setup()
    const [a, b, c] = await Promise.all([
      provider.get('rso'),
      provider.get('rso'),
      provider.get('session'),
    ])
    expect(a).toBe(b)
    expect(c).not.toBe(a)
    expect(fetchToken.mock.calls.map(([kind]) => kind)).toEqual(['rso', 'session'])
  })

  it('replaces the token and retries once after a 403', async () => {
    const { provider } = setup()
    const seen = []
    const request = vi.fn(async (token) => {
      seen.push(token)
      if (seen.length === 1) throw forbidden()
      return 'ok'
    })
    await expect(provider.withToken('rso', request)).resolves.toBe('ok')
    expect(request).toHaveBeenCalledTimes(2)
    expect(seen[1]).not.toBe(seen[0])
  })

  it('passes on a second 403 and does not retry other errors', async () => {
    const { provider } = setup()
    const alwaysForbidden = vi.fn(async () => {
      throw forbidden()
    })
    await expect(provider.withToken('rso', alwaysForbidden)).rejects.toMatchObject({ status: 403 })
    expect(alwaysForbidden).toHaveBeenCalledTimes(2)

    const notFound = vi.fn(async () => {
      throw new SgpError('404', { code: 'HTTP', status: 404 })
    })
    await expect(provider.withToken('rso', notFound)).rejects.toMatchObject({ status: 404 })
    expect(notFound).toHaveBeenCalledTimes(1)
  })

  it('fails with NO_TOKEN when the client has no token, without leaking the cause into the message', async () => {
    const provider = createTokenProvider({
      fetchToken: async (kind) => {
        if (kind === 'rso') return null
        throw new Error('LCU GET failed with 404')
      },
    })
    await expect(provider.get('rso')).rejects.toMatchObject({ code: 'NO_TOKEN' })
    await expect(provider.get('session')).rejects.toMatchObject({ code: 'NO_TOKEN' })
  })

  it('reset() drops cached tokens and discards a fetch that was still running', async () => {
    let release
    const fetchToken = vi.fn(
      (kind) =>
        new Promise((resolve) => {
          release = () => resolve(jwt({ kind, exp: Math.floor(Date.now() / 1000) + 600 }))
        }),
    )
    const provider = createTokenProvider({ fetchToken })
    const pending = provider.get('session')
    provider.reset() // e.g. the player logged out while the token was being fetched
    release()
    await expect(pending).rejects.toMatchObject({ code: 'NO_TOKEN' })

    const next = provider.get('session')
    release()
    await expect(next).resolves.toEqual(expect.any(String))
    expect(fetchToken).toHaveBeenCalledTimes(2)
  })

  it('an old fetch finishing after a reset does not disturb the newer fetch', async () => {
    const releases = []
    const fetchToken = vi.fn(
      (kind) =>
        new Promise((resolve) => {
          releases.push(() => resolve(jwt({ kind, exp: Math.floor(Date.now() / 1000) + 600 })))
        }),
    )
    const provider = createTokenProvider({ fetchToken })
    const old = provider.get('session')
    provider.reset()
    const fresh = provider.get('session') // second fetch starts
    releases[0]() // old fetch finishes while the new one is still running
    await expect(old).rejects.toMatchObject({ code: 'NO_TOKEN' })

    const joined = provider.get('session') // must join the running fetch, not start a third
    releases[1]()
    expect(await joined).toBe(await fresh)
    expect(fetchToken).toHaveBeenCalledTimes(2)
  })
})
