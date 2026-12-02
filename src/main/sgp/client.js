import { SgpError } from './errors.js'
import { resolveEndpoint } from './hosts.js'
import { summonerSchema } from './schemas.js'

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
 * Read-only HTTPS client for SGP. Every call resolves its host from the client's region, runs
 * through the token provider (403 -> refresh + one retry), validates the body with zod and
 * returns the normalised shape. All failures are SgpErrors; messages never contain tokens.
 *
 * @param {{
 *   tokens: TokenProvider,
 *   getRegion: () => SgpRegion | null,
 *   fetchImpl?: typeof fetch,
 *   timeoutMs?: number,
 * }} options
 */
export function createSgpClient({ tokens, getRegion, fetchImpl = fetch, timeoutMs = 10_000 }) {
  /**
   * @template T
   * @param {keyof typeof import('./hosts.js').ENDPOINTS} endpoint
   * @param {string} path  Starts with `/`; parameters already validated and encoded.
   * @param {import('zod').ZodType<T>} schema
   * @returns {Promise<T>}
   */
  async function call(endpoint, path, schema) {
    const { baseUrl, token: kind } = resolveEndpoint(endpoint, getRegion())
    const label = `SGP ${endpoint}`

    return tokens.withToken(kind, async (token) => {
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
        const detail =
          /text\/plain/.test(res.headers.get('content-type') ?? '') && text.length <= 100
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
    })
  }

  return {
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

    /** For endpoint modules added later (match history in step 5). */
    call,
  }
}

/** @typedef {ReturnType<typeof createSgpClient>} SgpClient */
