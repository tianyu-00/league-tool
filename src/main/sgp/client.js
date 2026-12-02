import { createCache } from './cache.js'
import { SgpError } from './errors.js'
import { resolveEndpoint } from './hosts.js'
import { createRateLimiter } from './rate-limit.js'
import { matchHistorySchema, summonerSchema } from './schemas.js'

/** @typedef {import('./hosts.js').SgpRegion} SgpRegion */
/** @typedef {import('./tokens.js').TokenProvider} TokenProvider */
/** @typedef {import('./types.js').SgpSummoner} SgpSummoner */

// Riot puuids are URL-safe ids; anything else never goes into a request path.
const PUUID = /^[A-Za-z0-9_-]{1,128}$/
const DEFAULT_RETRY_AFTER_MS = 30_000

/** @param {string} puuid */
function checkPuuid(puuid) {
  if (typeof puuid !== 'string' || !PUUID.test(puuid)) {
    throw new SgpError('Invalid player id', { code: 'INVALID_INPUT' })
  }
}

/**
 * `Retry-After` in ms: seconds or an HTTP date. Falls back to 30 s.
 *
 * @param {string | null} header
 * @param {number} now
 */
export function parseRetryAfter(header, now = Date.now()) {
  if (header) {
    const seconds = Number(header)
    if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000
    const date = Date.parse(header)
    if (!Number.isNaN(date)) return Math.max(0, date - now)
  }
  return DEFAULT_RETRY_AFTER_MS
}

/** How long each endpoint's results are cached. */
const TTL_MS = {
  summoner: 5 * 60_000,
  matchHistory: 60_000,
}

/**
 * Read-only HTTPS client for SGP. Every call goes cache -> token -> rate limiter -> fetch:
 * cached results are reused, the token provider handles 403 (refresh + one retry), the limiter
 * spaces requests per host and backs off after a 429. Bodies are validated with zod and returned
 * normalised. All failures are SgpErrors; messages never contain tokens.
 *
 * @param {{
 *   tokens: TokenProvider,
 *   getRegion: () => SgpRegion | null,
 *   cache?: import('./cache.js').SgpCache,
 *   limiter?: import('./rate-limit.js').SgpRateLimiter,
 *   fetchImpl?: typeof fetch,
 *   timeoutMs?: number,
 * }} options
 */
export function createSgpClient({
  tokens,
  getRegion,
  cache = createCache(),
  limiter = createRateLimiter(),
  fetchImpl = fetch,
  timeoutMs = 10_000,
}) {
  /**
   * @template T
   * @param {keyof typeof import('./hosts.js').ENDPOINTS} endpoint
   * @param {string} path  Starts with `/`; parameters already validated and encoded.
   * @param {import('zod').ZodType<T>} schema
   * @returns {Promise<T>}
   */
  function call(endpoint, path, schema) {
    const { baseUrl, token: kind } = resolveEndpoint(endpoint, getRegion())
    // The token is not part of the key: the cache is cleared whenever the account changes.
    return cache.getOrLoad(`${baseUrl}${path}`, TTL_MS[endpoint] ?? 60_000, () =>
      tokens.withToken(kind, (token) =>
        limiter.schedule(baseUrl, () => fetchOnce(endpoint, baseUrl, path, schema, token)),
      ),
    )
  }

  /**
   * One HTTP request, mapped to a validated result or an SgpError.
   *
   * @template T
   * @param {string} endpoint
   * @param {string} baseUrl
   * @param {string} path
   * @param {import('zod').ZodType<T>} schema
   * @param {string} token
   * @returns {Promise<T>}
   */
  async function fetchOnce(endpoint, baseUrl, path, schema, token) {
    const label = `SGP ${endpoint}`
    let res
    try {
      res = await fetchImpl(`${baseUrl}${path}`, {
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
        // Never follow a redirect: the token must only reach the SGP host we resolved.
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (error) {
      const timedOut = /** @type {any} */ (error)?.name === 'TimeoutError'
      throw new SgpError(`${label} ${timedOut ? 'timed out' : 'could not connect'}`, {
        code: timedOut ? 'TIMEOUT' : 'NETWORK',
        cause: error,
      })
    }

    if (res.status === 429) {
      const retryAfterMs = parseRetryAfter(res.headers.get('retry-after'))
      throw new SgpError(`${label} is rate limited`, {
        code: 'RATE_LIMITED',
        status: 429,
        retryAfterMs,
      })
    }

    const text = await res.text().catch(() => '')
    if (!res.ok) {
      // Short plain-text bodies like "RBAC: access denied" help diagnose; never long ones.
      const detail = /text\/plain/.test(res.headers.get('content-type') ?? '') && text.length <= 100
      throw new SgpError(`${label} failed with ${res.status}${detail ? `: ${text}` : ''}`, {
        code: 'HTTP',
        status: res.status,
      })
    }

    let body
    try {
      body = JSON.parse(text)
    } catch (error) {
      throw new SgpError(`${label} returned invalid JSON`, {
        code: 'INVALID_RESPONSE',
        cause: error,
      })
    }
    const parsed = schema.safeParse(body)
    if (!parsed.success) {
      // Paths only: the issues' messages can quote values from the response.
      const fields = [...new Set(parsed.error.issues.map((i) => i.path.join('.') || '(root)'))]
      throw new SgpError(`${label} returned an unexpected shape (${fields.join(', ')})`, {
        code: 'INVALID_RESPONSE',
      })
    }
    return parsed.data
  }

  return {
    /** Drop cached results, e.g. on logout or account change. */
    clearCache: () => cache.clear(),

    /**
     * @param {string} puuid
     * @returns {Promise<SgpSummoner>}
     */
    async getSummoner(puuid) {
      checkPuuid(puuid)
      const platformId = getRegion()?.platformId
      if (!platformId) {
        throw new SgpError('No platform id for this region', { code: 'UNSUPPORTED_REGION' })
      }
      const path = `/summoner-ledge/v1/regions/${platformId.toLowerCase()}/summoners/puuid/${puuid}`
      return call('summoner', path, summonerSchema)
    },

    /**
     * A page of the player's match history, newest first. An unknown puuid gives no games.
     *
     * @param {string} puuid
     * @param {{ start?: number, count?: number }} [page]  count: 1–50.
     * @returns {Promise<import('./types.js').SgpMatchHistoryPage>}
     */
    async getMatchHistoryPage(puuid, { start = 0, count = 20 } = {}) {
      checkPuuid(puuid)
      if (
        !Number.isInteger(start) ||
        start < 0 ||
        !Number.isInteger(count) ||
        count < 1 ||
        count > 50
      ) {
        throw new SgpError('Invalid match history page', { code: 'INVALID_INPUT' })
      }
      const path = `/match-history-query/v1/products/lol/player/${puuid}/SUMMARY?startIndex=${start}&count=${count}`
      return call('matchHistory', path, matchHistorySchema)
    },
  }
}

/** @typedef {ReturnType<typeof createSgpClient>} SgpClient */
