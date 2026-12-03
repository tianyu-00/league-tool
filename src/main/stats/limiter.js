import { StatsError } from './errors.js'

/**
 * Per-host request limiter for the stats sites. Requests to one host run one at a time and start
 * at least `minIntervalMs` apart. A 429 (a StatsError with code RATE_LIMITED) pauses that host for
 * its `retryAfterMs`; requests during the pause fail at once instead of waiting. At most
 * `maxQueue` requests can wait per host, so a runaway loop fails fast instead of piling up.
 *
 * Same behaviour as the SGP limiter, which is tied to SgpError and so cannot be shared.
 *
 * @param {{
 *   minIntervalMs?: number,
 *   maxQueue?: number,
 *   now?: () => number,
 *   sleep?: (ms: number) => Promise<void>,
 * }} [options]
 */
export function createHostLimiter({
  minIntervalMs = 500,
  maxQueue = 10,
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
    new StatsError('The stats site is rate limiting requests; try again shortly', {
      code: 'RATE_LIMITED',
      retryAfterMs: ms,
    })

  return {
    /**
     * @template T
     * @param {string} host  e.g. `https://lol-api-champion.op.gg`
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
            if (
              error instanceof StatsError &&
              error.code === 'RATE_LIMITED' &&
              error.retryAfterMs
            ) {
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
  }
}
