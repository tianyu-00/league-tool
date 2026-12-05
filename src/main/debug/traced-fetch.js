/**
 * A `fetch` that tells the debug log about each exchange: method, address, status, how long it took
 * and the body that came back. The request's headers are never recorded (the Riot servers get a
 * login token in one), and with debug mode off the request goes straight through, nothing read,
 * nothing kept.
 *
 * @param {{
 *   log: Pick<import('./logger.js').DebugLog, 'isOn' | 'record'>,
 *   base?: typeof fetch,
 *   now?: () => number,
 * }} options
 * @returns {typeof fetch}
 */
export function createTracedFetch({ log, base = fetch, now = Date.now }) {
  return async (input, init) => {
    if (!log.isOn()) return base(input, init)
    const method = init?.method ?? 'GET'
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const started = now()
    /** @type {Response} */
    let res
    try {
      res = await base(input, init)
    } catch (error) {
      log.record({
        source: 'remote',
        level: 'warn',
        message: `${method} ${url} failed`,
        data: {
          ms: now() - started,
          error: /** @type {Error} */ (error)?.message ?? String(error),
        },
      })
      throw error
    }
    // Read a copy, so the caller still gets the body.
    const text = await res
      .clone()
      .text()
      .catch(() => null)
    let body = text
    try {
      body = text === null || text === '' ? text : JSON.parse(text)
    } catch {
      // not JSON: kept as text
    }
    log.record({
      source: 'remote',
      level: res.ok ? 'info' : 'warn',
      message: `${method} ${url} -> ${res.status}`,
      data: { ms: now() - started, request: init?.body, response: body },
    })
    return res
  }
}
