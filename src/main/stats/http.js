import { APP_NAME } from '@shared/app-info.js'
import { createCache } from '../sgp/cache.js'
import { StatsError } from './errors.js'
import { createHostLimiter } from './limiter.js'

const DEFAULT_RETRY_AFTER_MS = 30_000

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
 * Failures worth one more try: no answer at all or a server error.
 *
 * @param {unknown} error
 */
function isTransient(error) {
  if (!(error instanceof StatsError)) return false
  return (
    error.code === 'NETWORK' ||
    error.code === 'TIMEOUT' ||
    (error.code === 'HTTP' && (error.status ?? 0) >= 500)
  )
}

/**
 * Read-only JSON GETs for the stats sites. Every call goes cache -> rate limiter -> fetch: results
 * are reused for `ttlMs`, requests are spaced per host and back off after a 429, and a request
 * that gets no answer or a 5xx is retried once. Bodies are size-capped, parsed and validated with
 * zod; all failures are StatsErrors. Nothing identifying the player is ever sent: no cookies, no
 * tokens, only the app name as user agent.
 *
 * @param {{
 *   cache?: import('../sgp/cache.js').SgpCache,
 *   limiter?: ReturnType<typeof createHostLimiter>,
 *   fetchImpl?: typeof fetch,
 *   timeoutMs?: number,
 *   retryDelayMs?: number,
 *   maxBytes?: number,
 *   log?: (message: string) => void,
 * }} [options]
 */
export function createHttp({
  cache = createCache({ maxEntries: 200 }),
  limiter = createHostLimiter(),
  fetchImpl = fetch,
  timeoutMs = 15_000,
  retryDelayMs = 500,
  maxBytes = 5_000_000,
  log = (message) => console.warn(message),
} = {}) {
  /**
   * @template T
   * @param {string} url
   * @param {(text: string, label: string) => T} decode  Turns the body into the result; throws a
   *   StatsError when it is not what was expected.
   * @param {string} accept
   * @returns {Promise<T>}
   */
  async function fetchOnce(url, decode, accept) {
    const { host, pathname } = new URL(url)
    const label = `${host}${pathname}`
    let res
    try {
      res = await fetchImpl(url, {
        headers: { Accept: accept, 'User-Agent': APP_NAME },
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (error) {
      const timedOut = /** @type {any} */ (error)?.name === 'TimeoutError'
      throw new StatsError(`${label} ${timedOut ? 'timed out' : 'could not connect'}`, {
        code: timedOut ? 'TIMEOUT' : 'NETWORK',
        cause: error,
      })
    }

    if (res.status === 429) {
      throw new StatsError(`${label} is rate limited`, {
        code: 'RATE_LIMITED',
        status: 429,
        retryAfterMs: parseRetryAfter(res.headers.get('retry-after')),
      })
    }
    if (!res.ok) {
      throw new StatsError(`${label} failed with ${res.status}`, {
        code: 'HTTP',
        status: res.status,
      })
    }
    if (Number(res.headers.get('content-length')) > maxBytes) {
      throw new StatsError(`${label} is too large`, { code: 'INVALID_RESPONSE' })
    }

    const text = await res.text().catch((error) => {
      throw new StatsError(`${label} could not be read`, { code: 'NETWORK', cause: error })
    })
    if (text.length > maxBytes) {
      throw new StatsError(`${label} is too large`, { code: 'INVALID_RESPONSE' })
    }
    return decode(text, label)
  }

  /**
   * @template T
   * @param {import('zod').ZodType<T>} schema
   * @returns {(text: string, label: string) => T}
   */
  const decodeJson = (schema) => (text, label) => {
    let body
    try {
      body = JSON.parse(text)
    } catch (error) {
      throw new StatsError(`${label} returned invalid JSON`, {
        code: 'INVALID_RESPONSE',
        cause: error,
      })
    }
    const parsed = schema.safeParse(body)
    if (!parsed.success) {
      // Paths only: the issues' messages can quote values from the response.
      const fields = [...new Set(parsed.error.issues.map((i) => i.path.join('.') || '(root)'))]
      throw new StatsError(`${label} returned an unexpected shape (${fields.join(', ')})`, {
        code: 'INVALID_RESPONSE',
      })
    }
    return parsed.data
  }

  /**
   * One request through cache -> limiter -> fetch, retried once on a transient failure.
   *
   * @template T
   * @param {string} url
   * @param {(text: string, label: string) => T} decode
   * @param {string} accept
   * @param {number} ttlMs
   * @returns {Promise<T>}
   */
  function load(url, decode, accept, ttlMs) {
    const { origin } = new URL(url)
    const attempt = () => limiter.schedule(origin, () => fetchOnce(url, decode, accept))
    return cache.getOrLoad(url, ttlMs, async () => {
      try {
        return await attempt()
      } catch (error) {
        if (!isTransient(error)) throw error
        log(`${/** @type {Error} */ (error).message}; retrying once`)
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs))
        return attempt()
      }
    })
  }

  return {
    /**
     * @template T
     * @param {string} url  Absolute https URL; parameters already validated and encoded.
     * @param {import('zod').ZodType<T>} schema
     * @param {number} ttlMs  How long the validated result is reused.
     * @returns {Promise<T>}
     */
    getJson(url, schema, ttlMs) {
      return load(url, decodeJson(schema), 'application/json', ttlMs)
    },

    /**
     * A web page, read by `parse` (which throws a StatsError for a page it does not understand).
     * Same cache, limiter and size cap as `getJson`.
     *
     * @template T
     * @param {string} url  Absolute https URL.
     * @param {(html: string) => T} parse
     * @param {number} ttlMs
     * @returns {Promise<T>}
     */
    getPage(url, parse, ttlMs) {
      return load(
        url,
        (text, label) => {
          try {
            return parse(text)
          } catch (error) {
            if (error instanceof StatsError) throw error
            throw new StatsError(`${label} could not be read`, {
              code: 'INVALID_RESPONSE',
              cause: error,
            })
          }
        },
        'text/html',
        ttlMs,
      )
    },

    /** Drop cached results. */
    clearCache: () => cache.clear(),
  }
}

/** @typedef {ReturnType<typeof createHttp>} StatsHttp */
