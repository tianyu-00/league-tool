/**
 * @typedef {'NO_TOKEN' | 'UNSUPPORTED_REGION' | 'INVALID_INPUT' | 'HTTP' | 'RATE_LIMITED'
 *   | 'TIMEOUT' | 'NETWORK' | 'INVALID_RESPONSE'} SgpErrorCode
 *   NO_TOKEN: the LCU could not provide the token this endpoint needs (not logged in, client gone).
 *   INVALID_INPUT: a parameter (e.g. a puuid) is malformed; nothing was sent.
 *   UNSUPPORTED_REGION: no usable SGP host for this endpoint in the client's config.
 *   HTTP: SGP answered with a non-2xx status (403 also covers a bad or expired token).
 *   RATE_LIMITED: 429; `retryAfterMs` says how long to wait.
 *   TIMEOUT / NETWORK: no usable response.
 *   INVALID_RESPONSE: the body did not match the expected schema.
 */

export class SgpError extends Error {
  /**
   * @param {string} message  Must never contain tokens.
   * @param {{ code: SgpErrorCode, status?: number, retryAfterMs?: number, cause?: unknown }} details
   */
  constructor(message, { code, status, retryAfterMs, cause }) {
    super(message, { cause })
    this.name = 'SgpError'
    this.code = code
    this.status = status
    this.retryAfterMs = retryAfterMs
  }
}
