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

/**
 * Failures worth one more try: no answer at all (a dropped or stale connection, a timeout) or a
 * server error. 4xx answers, bad input and bad responses would fail the same way again.
 *
 * @param {unknown} error
 */
function isTransient(error) {
  if (!(error instanceof SgpError)) return false
  return (
    error.code === 'NETWORK' ||
    error.code === 'TIMEOUT' ||
    (error.code === 'HTTP' && (error.status ?? 0) >= 500)
  )
}

/**
 * Short description of why a request failed, for the log: the error and the low-level code
 * (e.g. ECONNRESET, UND_ERR_SOCKET) fetch wraps in its cause. Never includes tokens.
 *
 * @param {SgpError} error
 */
function describeFailure(error) {
  /** @type {any} */
  let cause = error.cause
  const codes = []
  while (cause && codes.length < 3) {
    if (cause.code) codes.push(cause.code)
    else if (cause.name && cause.name !== 'Error') codes.push(cause.name)
    cause = cause.cause
  }
  return codes.length ? `${error.message} (${codes.join(' / ')})` : error.message
}

/** How long each endpoint's results are cached. */
const TTL_MS = {
  summoner: 5 * 60_000,
  matchHistory: 60_000,
}

/**
 * Read-only HTTPS client for SGP. Every call goes cache -> token -> rate limiter -> fetch:
 * cached results are reused, the token provider handles 403 (refresh + one retry), the limiter
 * spaces requests per host and backs off after a 429. A request that gets no answer or a 5xx is
 * retried once after `retryDelayMs`. Bodies are validated with zod and returned
 * normalised. All failures are SgpErrors; messages never contain tokens.
 *
 * @param {{
 *   tokens: TokenProvider,
 *   getRegion: () => SgpRegion | null,
 *   cache?: import('./cache.js').SgpCache,
 *   limiter?: import('./rate-limit.js').SgpRateLimiter,
 *   fetchImpl?: typeof fetch,
 *   timeoutMs?: number,
 *   retryDelayMs?: number,
 *   log?: (message: string) => void,
 * }} options
 */
export function createSgpClient({
  tokens,
  getRegion,
  cache = createCache(),
  limiter = createRateLimiter(),
  fetchImpl = fetch,
  timeoutMs = 10_000,
  retryDelayMs = 500,
  log = (message) => console.warn(message),
}) {
  /**
   * @template T
   * @param {keyof typeof import('./hosts.js').ENDPOINTS} endpoint
   * @param {string} path  Starts with `/`; parameters already validated and encoded.
   * @param {import('zod').ZodType<T>} schema
   * @param {{ fresh?: boolean }} [options]  fresh: skip a cached answer (a game just ended).
   * @returns {Promise<T>}
   */
  function call(endpoint, path, schema, { fresh = false } = {}) {
    const { baseUrl, token: kind } = resolveEndpoint(endpoint, getRegion())
    // The token is not part of the key: the cache is cleared whenever the account changes.
    const attempt = () =>
      tokens.withToken(kind, (token) =>
        limiter.schedule(baseUrl, () => fetchOnce(endpoint, baseUrl, path, schema, token)),
      )
    if (fresh) cache.delete(`${baseUrl}${path}`)
    return cache.getOrLoad(`${baseUrl}${path}`, TTL_MS[endpoint] ?? 60_000, async () => {
      try {
        return await attempt()
      } catch (error) {
        if (!isTransient(error)) throw error
        log(`${describeFailure(/** @type {SgpError} */ (error))}; retrying once`)
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs))
        try {
          return await attempt()
        } catch (again) {
          if (again instanceof SgpError) log(`${describeFailure(again)}; giving up`)
          throw again
        }
      }
    })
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
     * @param {{ start?: number, count?: number, queueId?: number, fresh?: boolean }} [page]
     *   count: 1–50; queueId: only games of that queue (filtered by Riot, so older games are reached
     *   too); fresh: ignore a cached page (used right after a game, when it is out of date).
     * @returns {Promise<import('./types.js').SgpMatchHistoryPage>}
     */
    async getMatchHistoryPage(puuid, { start = 0, count = 20, queueId, fresh = false } = {}) {
      checkPuuid(puuid)
      if (
        !Number.isInteger(start) ||
        start < 0 ||
        !Number.isInteger(count) ||
        count < 1 ||
        count > 50 ||
        (queueId !== undefined && !(Number.isInteger(queueId) && queueId > 0 && queueId < 100_000))
      ) {
        throw new SgpError('Invalid match history page', { code: 'INVALID_INPUT' })
      }
      const path = `/match-history-query/v1/products/lol/player/${puuid}/SUMMARY?startIndex=${start}&count=${count}${queueId ? `&tag=q_${queueId}` : ''}`
      return call('matchHistory', path, matchHistorySchema, { fresh })
    },
  }
}

/** @typedef {ReturnType<typeof createSgpClient>} SgpClient */
