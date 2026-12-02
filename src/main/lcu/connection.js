import { EventEmitter } from 'node:events'
import { findCredentials as defaultFindCredentials } from './lockfile.js'
import { LcuSocket } from './socket.js'

/** @typedef {import('./types.js').LcuCredentials} LcuCredentials */
/** @typedef {import('./client.js').LcuClient} LcuClient */
/** @typedef {'disconnected' | 'connecting' | 'connected'} LcuConnectionState */

/**
 * @typedef {Object} LcuConnectionOptions
 * @property {LcuClient} client  Receives the credentials while connected, null otherwise.
 * @property {(options: { useProcess: boolean }) => Promise<LcuCredentials | null>} [findCredentials]
 * @property {(credentials: LcuCredentials) => import('node:events').EventEmitter & { close(): void }} [createSocket]
 *   Must emit `open`, `event` and exactly one `close`.
 * @property {number} [pollIntervalMs]  How often to look for the client while it is not running.
 * @property {number} [processLookupEvery]  Use the slow process lookup on every Nth poll.
 * @property {number} [backoffMs]  First retry delay after a failed connect; doubles per failure.
 * @property {number} [maxBackoffMs]
 */

/**
 * Keeps an LCU connection alive: `disconnected -> connecting -> connected`.
 *
 * While disconnected it polls for credentials. A socket that fails before opening (client still
 * starting, or a stale lockfile after a crash) is retried with exponential backoff. When a live
 * connection closes (client exit or restart) it goes back to polling, so new credentials are
 * picked up.
 *
 * Events: `status` (LcuConnectionState), `event` (LcuEvent).
 */
export class LcuConnection extends EventEmitter {
  /** @type {LcuConnectionState} */
  #state = 'disconnected'
  #running = false
  /** @type {ReturnType<typeof setTimeout> | null} */
  #timer = null
  /** @type {ReturnType<NonNullable<LcuConnectionOptions['createSocket']>> | null} */
  #socket = null
  #polls = 0
  #failures = 0
  #options

  /** @param {LcuConnectionOptions} options */
  constructor({
    client,
    findCredentials = defaultFindCredentials,
    createSocket = (credentials) => new LcuSocket(credentials),
    pollIntervalMs = 3000,
    processLookupEvery = 10,
    backoffMs = 1000,
    maxBackoffMs = 30_000,
  }) {
    super()
    this.#options = {
      client,
      findCredentials,
      createSocket,
      pollIntervalMs,
      processLookupEvery,
      backoffMs,
      maxBackoffMs,
    }
  }

  /** @returns {LcuConnectionState} */
  get state() {
    return this.#state
  }

  start() {
    if (this.#running) return
    this.#running = true
    this.#polls = 0
    this.#failures = 0
    this.#schedule(0)
  }

  stop() {
    this.#running = false
    if (this.#timer) clearTimeout(this.#timer)
    this.#timer = null
    const socket = this.#socket
    this.#socket = null
    socket?.close()
    this.#options.client.setCredentials(null)
    this.#setState('disconnected')
  }

  /** @param {LcuConnectionState} state */
  #setState(state) {
    if (state === this.#state) return
    this.#state = state
    this.emit('status', state)
  }

  /** @param {number} delayMs */
  #schedule(delayMs) {
    if (this.#timer) clearTimeout(this.#timer)
    this.#timer = setTimeout(() => {
      this.#timer = null
      this.#attempt()
    }, delayMs)
  }

  async #attempt() {
    const useProcess = this.#polls % this.#options.processLookupEvery === 0
    this.#polls++
    let credentials = null
    try {
      credentials = await this.#options.findCredentials({ useProcess })
    } catch {
      // Treat lookup failures like "client not running".
    }
    if (!this.#running) return
    if (credentials) {
      this.#connect(credentials)
    } else {
      // Only report disconnected once there is no running client, so retries while the client
      // starts up don't flicker the status.
      this.#failures = 0
      this.#setState('disconnected')
      this.#schedule(this.#options.pollIntervalMs)
    }
  }

  /** @param {LcuCredentials} credentials */
  #connect(credentials) {
    this.#setState('connecting')
    let socket
    try {
      socket = this.#options.createSocket(credentials)
    } catch {
      this.#retryAfterFailure()
      return
    }
    this.#socket = socket

    socket.on('open', () => {
      if (socket !== this.#socket) return
      this.#failures = 0
      this.#options.client.setCredentials(credentials)
      this.#setState('connected')
    })
    socket.on('event', (event) => {
      if (socket === this.#socket) this.emit('event', event)
    })
    socket.on('close', () => {
      if (socket !== this.#socket) return
      this.#socket = null
      const wasConnected = this.#state === 'connected'
      this.#options.client.setCredentials(null)
      if (!this.#running) return
      if (wasConnected) {
        // Client exited or restarted: look for fresh credentials, starting with the full lookup.
        this.#setState('disconnected')
        this.#polls = 0
        this.#schedule(this.#options.pollIntervalMs)
      } else {
        this.#retryAfterFailure()
      }
    })
  }

  /** Retry with backoff, staying `connecting` until a lookup finds no client. */
  #retryAfterFailure() {
    if (!this.#running) return
    const { backoffMs, maxBackoffMs } = this.#options
    const delay = Math.min(backoffMs * 2 ** this.#failures, maxBackoffMs)
    this.#failures++
    this.#schedule(delay)
  }
}
