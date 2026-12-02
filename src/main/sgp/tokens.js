import { SgpError } from './errors.js'

/** @typedef {import('./hosts.js').SgpTokenKind} SgpTokenKind */

/**
 * Expiry of a JWT in ms since epoch, from its `exp` claim. Decoded without verifying: it is only
 * used to decide when to fetch a fresh token. Null if it is not a JWT or has no `exp`.
 *
 * @param {string} token
 * @returns {number | null}
 */
export function jwtExpiryMs(token) {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  try {
    const { exp } = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
    return typeof exp === 'number' ? exp * 1000 : null
  } catch {
    return null
  }
}

/**
 * Tokens for SGP requests. Each kind is fetched through `fetchToken` (the service passes one that
 * asks the LCU), cached until shortly before it expires, and shared between concurrent callers.
 *
 * Tokens are secrets: they are only handed to `withToken` callbacks, never logged, and error
 * messages never contain them.
 *
 * @param {{
 *   fetchToken: (kind: SgpTokenKind) => Promise<string | null>,
 *   refreshMarginMs?: number,
 *   fallbackTtlMs?: number,
 *   now?: () => number,
 * }} options
 *   refreshMarginMs: fetch a new token this long before `exp`.
 *   fallbackTtlMs: how long to keep a token that has no readable `exp`.
 */
export function createTokenProvider({
  fetchToken,
  refreshMarginMs = 60_000,
  fallbackTtlMs = 5 * 60_000,
  now = Date.now,
}) {
  /** @type {Map<SgpTokenKind, { token: string, refreshAt: number }>} */
  const cache = new Map()
  /** @type {Map<SgpTokenKind, Promise<string>>} */
  const inFlight = new Map()
  // Bumped by reset(); results of fetches started before a reset are discarded.
  let generation = 0

  /** @param {SgpTokenKind} kind */
  async function fetchFresh(kind) {
    const started = generation
    let token
    try {
      token = await fetchToken(kind)
    } catch (error) {
      throw new SgpError(`Could not get the ${kind} token from the League client`, {
        code: 'NO_TOKEN',
        cause: error,
      })
    }
    if (started !== generation) {
      throw new SgpError('The League client session changed', { code: 'NO_TOKEN' })
    }
    if (typeof token !== 'string' || !token) {
      throw new SgpError(`The League client has no ${kind} token`, { code: 'NO_TOKEN' })
    }
    const expiry = jwtExpiryMs(token)
    const refreshAt = expiry === null ? now() + fallbackTtlMs : expiry - refreshMarginMs
    cache.set(kind, { token, refreshAt })
    return token
  }

  /**
   * @param {SgpTokenKind} kind
   * @returns {Promise<string>}
   * @throws {SgpError} NO_TOKEN
   */
  function get(kind) {
    const cached = cache.get(kind)
    if (cached && now() < cached.refreshAt) return Promise.resolve(cached.token)
    let pending = inFlight.get(kind)
    if (!pending) {
      const fetching = fetchFresh(kind).finally(() => {
        // After a reset a newer fetch may own this slot; only remove our own entry.
        if (inFlight.get(kind) === fetching) inFlight.delete(kind)
      })
      pending = fetching
      inFlight.set(kind, pending)
    }
    return pending
  }

  /** @param {SgpTokenKind} kind */
  function invalidate(kind) {
    cache.delete(kind)
  }

  return {
    get,
    invalidate,

    /** Drop all tokens, e.g. when the client disconnects or the account changes. */
    reset() {
      generation++
      cache.clear()
      inFlight.clear()
    },

    /**
     * Run a request with a token. SGP answers 403 for a missing or expired token, so on a 403
     * the token is replaced and the request retried once; a second 403 is passed on.
     *
     * @template T
     * @param {SgpTokenKind} kind
     * @param {(token: string) => Promise<T>} request
     * @returns {Promise<T>}
     */
    async withToken(kind, request) {
      const token = await get(kind)
      try {
        return await request(token)
      } catch (error) {
        if (!(error instanceof SgpError) || error.code !== 'HTTP' || error.status !== 403) {
          throw error
        }
        invalidate(kind)
        return request(await get(kind))
      }
    },
  }
}

/** @typedef {ReturnType<typeof createTokenProvider>} TokenProvider */
