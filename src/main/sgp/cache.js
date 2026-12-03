/**
 * In-memory TTL cache for SGP results. Concurrent loads of the same key share one load; failures
 * are not cached. Bounded: the least recently used entries are dropped past `maxEntries`.
 *
 * @param {{ maxEntries?: number, now?: () => number }} [options]
 */
export function createCache({ maxEntries = 500, now = Date.now } = {}) {
  /** @type {Map<string, { value: unknown, expiresAt: number }>} */
  const entries = new Map()
  /** @type {Map<string, Promise<unknown>>} */
  const inFlight = new Map()
  // Bumped by clear(); loads started before a clear are not stored.
  let generation = 0

  return {
    /**
     * @template T
     * @param {string} key
     * @param {number} ttlMs
     * @param {() => Promise<T>} load
     * @returns {Promise<T>}
     */
    getOrLoad(key, ttlMs, load) {
      const hit = entries.get(key)
      if (hit) {
        if (hit.expiresAt > now()) {
          // Re-insert to mark as recently used (Map keeps insertion order).
          entries.delete(key)
          entries.set(key, hit)
          return Promise.resolve(/** @type {T} */ (hit.value))
        }
        entries.delete(key)
      }

      const running = inFlight.get(key)
      if (running) return /** @type {Promise<T>} */ (running)

      const started = generation
      const loading = Promise.resolve()
        .then(load)
        .then((value) => {
          if (started === generation) {
            entries.set(key, { value, expiresAt: now() + ttlMs })
            while (entries.size > maxEntries) entries.delete(entries.keys().next().value)
          }
          return value
        })
        .finally(() => {
          if (inFlight.get(key) === loading) inFlight.delete(key)
        })
      inFlight.set(key, loading)
      return loading
    },

    /** Forget one key, so the next load asks again (also a load already running for it). */
    delete(/** @type {string} */ key) {
      entries.delete(key)
      inFlight.delete(key)
    },

    /** Drop everything, e.g. on logout or account change. */
    clear() {
      generation++
      entries.clear()
      inFlight.clear()
    },

    get size() {
      return entries.size
    },
  }
}

/** @typedef {ReturnType<typeof createCache>} SgpCache */
