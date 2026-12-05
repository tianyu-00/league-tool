import http from 'node:http'
import https from 'node:https'

/** @typedef {import('./types.js').LcuCredentials} LcuCredentials */

/**
 * @typedef {'NOT_CONNECTED' | 'HTTP' | 'TIMEOUT' | 'BAD_RESPONSE'} LcuErrorCode
 *   NOT_CONNECTED: no credentials, or the client refused/dropped the connection.
 *   HTTP: the LCU answered with a non-2xx status.
 *   TIMEOUT: no response in time.
 *   BAD_RESPONSE: the body was not valid JSON.
 */

export class LcuError extends Error {
  /**
   * @param {string} message
   * @param {{ code: LcuErrorCode, path: string, status?: number, cause?: unknown }} details
   */
  constructor(message, { code, path, status, cause }) {
    super(message, { cause })
    this.name = 'LcuError'
    this.code = code
    this.path = path
    this.status = status
  }
}

/** Errors that mean the client is gone rather than that the request was bad. */
const CONNECTION_ERRORS = new Set(['ECONNREFUSED', 'ECONNRESET', 'EPIPE', 'EHOSTUNREACH'])

// The LCU serves a self-signed certificate. Verification is relaxed on this agent only, and the
// agent is only ever used for 127.0.0.1.
const lcuAgent = new https.Agent({ rejectUnauthorized: false, keepAlive: true })

/**
 * REST client for the LCU. Credentials are swapped in and out by the connection manager; with
 * none set, every request fails with NOT_CONNECTED.
 *
 * @param {{
 *   timeoutMs?: number,
 *   onTraffic?: (traffic: LcuTraffic) => void,
 * }} [options]  onTraffic: told about every request once it is over (the debug log). It gets the
 *   body sent and the body received; it must never throw into the request (errors are dropped).
 */
export function createLcuClient({ timeoutMs = 10_000, onTraffic } = {}) {
  /** @type {LcuCredentials | null} */
  let credentials = null

  /**
   * @param {string} method
   * @param {string} path  e.g. `/lol-gameflow/v1/gameflow-phase`
   * @param {unknown} [body]  Serialised as JSON when given.
   * @param {{ raw?: boolean }} [options]  raw: return the body as bytes (images and other assets).
   * @returns {Promise<any>} Parsed JSON (null for an empty body), or with `raw`
   *   `{ data: Buffer, contentType: string | null }`.
   */
  function send(method, path, body, { raw = false } = {}, meta = {}) {
    const creds = credentials
    if (!creds) {
      return Promise.reject(new LcuError('LCU not connected', { code: 'NOT_CONNECTED', path }))
    }

    const payload = body === undefined ? undefined : JSON.stringify(body)
    const isHttps = creds.protocol === 'https'
    const options = {
      host: '127.0.0.1',
      port: creds.port,
      path,
      method,
      agent: isHttps ? lcuAgent : undefined,
      auth: `riot:${creds.password}`,
      headers: {
        Accept: raw ? '*/*' : 'application/json',
        ...(payload !== undefined && {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        }),
      },
    }

    return new Promise((resolve, reject) => {
      const req = (isHttps ? https : http).request(options, (res) => {
        const chunks = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('error', (error) =>
          reject(
            new LcuError('LCU connection lost', { code: 'NOT_CONNECTED', path, cause: error }),
          ),
        )
        res.on('end', () => {
          const bytes = Buffer.concat(chunks)
          const status = res.statusCode ?? 0
          meta.status = status
          if (raw) {
            if (status < 200 || status >= 300) {
              const message = `LCU ${method} ${path} failed with ${status}`
              return reject(new LcuError(message, { code: 'HTTP', path, status }))
            }
            return resolve({ data: bytes, contentType: res.headers['content-type'] ?? null })
          }
          const text = bytes.toString('utf8')
          let data = null
          if (text) {
            try {
              data = JSON.parse(text)
            } catch (error) {
              if (status >= 200 && status < 300) {
                const message = `LCU ${method} ${path}: invalid JSON`
                return reject(
                  new LcuError(message, { code: 'BAD_RESPONSE', path, status, cause: error }),
                )
              }
            }
          }
          if (status < 200 || status >= 300) {
            const detail = typeof data?.message === 'string' ? `: ${data.message}` : ''
            const message = `LCU ${method} ${path} failed with ${status}${detail}`
            return reject(new LcuError(message, { code: 'HTTP', path, status }))
          }
          resolve(data)
        })
      })

      req.setTimeout(timeoutMs, () => {
        req.destroy(new LcuError(`LCU ${method} ${path} timed out`, { code: 'TIMEOUT', path }))
      })
      req.on('error', (error) => {
        if (error instanceof LcuError) return reject(error)
        const code = CONNECTION_ERRORS.has(/** @type {any} */ (error).code)
          ? 'NOT_CONNECTED'
          : 'BAD_RESPONSE'
        reject(
          new LcuError(`LCU ${method} ${path}: ${error.message}`, { code, path, cause: error }),
        )
      })
      req.end(payload)
    })
  }

  /**
   * One request. When a traffic hook is set, it hears the outcome: method, path, status, how long
   * it took, what was sent and what came back (or the error).
   *
   * @param {string} method
   * @param {string} path
   * @param {unknown} [body]
   * @param {{ raw?: boolean }} [options]
   * @returns {Promise<any>}
   */
  function request(method, path, body, options) {
    if (!onTraffic) return send(method, path, body, options)
    const started = Date.now()
    /** @type {{ status?: number }} */
    const meta = {}
    /** @param {Partial<LcuTraffic>} outcome */
    const report = (outcome) => {
      try {
        onTraffic({
          method,
          path,
          ms: Date.now() - started,
          request: body,
          raw: options?.raw === true,
          ...meta,
          ...outcome,
        })
      } catch {
        // the log must never break a request
      }
    }
    return send(method, path, body, options, meta).then(
      (data) => {
        // An image or other file: its size, not its bytes.
        report({
          response: options?.raw
            ? { bytes: data.data.length, contentType: data.contentType }
            : data,
        })
        return data
      },
      (error) => {
        report({ status: error?.status ?? meta.status, error: error?.message ?? String(error) })
        throw error
      },
    )
  }

  return {
    /** @param {LcuCredentials | null} next */
    setCredentials(next) {
      credentials = next
    },
    isConnected: () => credentials !== null,
    request,
    /** @param {string} path */
    get: (path) => request('GET', path),
    /**
     * @param {string} path
     * @returns {Promise<{ data: Buffer, contentType: string | null }>}
     */
    getRaw: (path) => request('GET', path, undefined, { raw: true }),
    /** @param {string} path @param {unknown} [body] */
    post: (path, body) => request('POST', path, body),
    /** @param {string} path @param {unknown} [body] */
    put: (path, body) => request('PUT', path, body),
    /** @param {string} path @param {unknown} [body] */
    patch: (path, body) => request('PATCH', path, body),
    /** @param {string} path */
    delete: (path) => request('DELETE', path),
  }
}

/**
 * @typedef {Object} LcuTraffic
 * @property {string} method
 * @property {string} path
 * @property {number} ms
 * @property {boolean} raw  A file (an image): the answer is its size, and the log skips these.
 * @property {number} [status]  The HTTP status, when there was an answer.
 * @property {unknown} [request]  The body that was sent.
 * @property {unknown} [response]  The body that came back (a file: its size).
 * @property {string} [error]  Why it failed.
 */

/** @typedef {ReturnType<typeof createLcuClient>} LcuClient */
