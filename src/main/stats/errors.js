/**
 * @typedef {'INVALID_INPUT' | 'HTTP' | 'RATE_LIMITED' | 'TIMEOUT' | 'NETWORK' | 'INVALID_RESPONSE'}
 *   StatsErrorCode
 *   INVALID_INPUT: a parameter (e.g. a champion id) is malformed; nothing was sent.
 *   HTTP: the site answered with a non-2xx status.
 *   RATE_LIMITED: 429; `retryAfterMs` says how long to wait.
 *   TIMEOUT / NETWORK: no usable response.
 *   INVALID_RESPONSE: the body was too large, not JSON, or did not match the expected schema.
 */

export class StatsError extends Error {
  /**
   * @param {string} message
   * @param {{ code: StatsErrorCode, status?: number, retryAfterMs?: number, cause?: unknown }} details
   */
  constructor(message, { code, status, retryAfterMs, cause }) {
    super(message, { cause })
    this.name = 'StatsError'
    this.code = code
    this.status = status
    this.retryAfterMs = retryAfterMs
  }
}
