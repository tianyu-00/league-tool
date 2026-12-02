import { SgpError } from './errors.js'

/**
 * Per-host request limiter for SGP. Requests to one host run one at a time and start at least
 * `minIntervalMs` apart. A 429 (an SgpError with code RATE_LIMITED) pauses that host for its
 * `retryAfterMs`; requests during the pause fail at once instead of waiting, so the UI never
 * hangs on a long pause. At most `maxQueue` requests can wait per host, so a runaway loop fails
 * fast instead of piling up.
 *
 * @param {{
 *   minIntervalMs?: number,
 *   maxQueue?: number,
 *   now?: () => number,
 *   sleep?: (ms: number) => Promise<void>,
 * }} [options]
 */
export function createRateLimiter({
  minIntervalMs = 300,
  maxQueue = 20,
  now = Date.now,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  /** @type {Map<string, { chain: Promise<void>, nextAt: number, pausedUntil: number, queued: number }>} */
  const hosts = new Map()

  /** @param {string} host */
  function stateFor(host) {
    let state = hosts.get(host)
    if (!state) {
      state = { chain: Promise.resolve(), nextAt: 0, pausedUntil: 0, queued: 0 }
      hosts.set(host, state)
    }
    return state
  }

  /** @param {number} ms */
  const rateLimited = (ms) =>
    new SgpError('SGP is rate limiting requests; try again shortly', {
      code: 'RATE_LIMITED',
      retryAfterMs: ms,
    })

  return {
    /**
     * @template T
     * @param {string} host  e.g. `https://euw-red.lol.sgp.pvp.net`
     * @param {() => Promise<T>} task
     * @returns {Promise<T>}
     */
    schedule(host, task) {
      const state = stateFor(host)
      if (state.queued >= maxQueue) return Promise.reject(rateLimited(minIntervalMs * maxQueue))
      state.queued++

      const run = state.chain.then(async () => {
        try {
          const paused = state.pausedUntil - now()
          if (paused > 0) throw rateLimited(paused)
          const wait = state.nextAt - now()
          if (wait > 0) await sleep(wait)
          state.nextAt = now() + minIntervalMs
          try {
            return await task()
          } catch (error) {
            if (error instanceof SgpError && error.code === 'RATE_LIMITED' && error.retryAfterMs) {
              state.pausedUntil = now() + error.retryAfterMs
            }
            throw error
          }
        } finally {
          state.queued--
        }
      })
      state.chain = run.then(
        () => {},
        () => {},
      )
      return run
    },

    /**
     * @param {string} host
     * @returns {number} ms until the host accepts requests again (0 if not paused).
     */
    pausedFor(host) {
      return Math.max(0, (hosts.get(host)?.pausedUntil ?? 0) - now())
    },
  }
}

/** @typedef {ReturnType<typeof createRateLimiter>} SgpRateLimiter */
