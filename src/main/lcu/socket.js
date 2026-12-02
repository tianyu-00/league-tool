import { EventEmitter } from 'node:events'
import WebSocket from 'ws'

/** @typedef {import('./types.js').LcuCredentials} LcuCredentials */
/** @typedef {import('./types.js').LcuEvent} LcuEvent */

// WAMP 1.0 opcodes used by the LCU.
const WAMP_SUBSCRIBE = 5
const WAMP_EVENT = 8
const EVENT_TOPIC = 'OnJsonApiEvent'
const EVENT_TYPES = new Set(['Create', 'Update', 'Delete'])

/**
 * Parse one websocket message. Returns null for anything that is not a well-formed JSON API
 * event (welcome frames, other topics, malformed JSON).
 *
 * @param {string} text  Frame `[8, "OnJsonApiEvent", { uri, eventType, data }]`.
 * @returns {LcuEvent | null}
 */
export function parseEventFrame(text) {
  let frame
  try {
    frame = JSON.parse(text)
  } catch {
    return null
  }
  if (!Array.isArray(frame) || frame[0] !== WAMP_EVENT || typeof frame[1] !== 'string') return null
  if (!frame[1].startsWith(EVENT_TOPIC)) return null
  const payload = frame[2]
  if (!payload || typeof payload.uri !== 'string' || !EVENT_TYPES.has(payload.eventType)) {
    return null
  }
  return { uri: payload.uri, eventType: payload.eventType, data: payload.data ?? null }
}

/**
 * Websocket connection to the LCU, subscribed to all JSON API events.
 *
 * Events: `open`, `event` (LcuEvent), `close` ({ code, reason }) — emitted exactly once, also when
 * the connection fails before opening. Errors are reported through `close`, never thrown.
 */
export class LcuSocket extends EventEmitter {
  #ws
  #closed = false

  /**
   * @param {LcuCredentials} credentials
   * @param {{ WebSocketImpl?: typeof WebSocket }} [options]  Injectable for tests.
   */
  constructor(credentials, { WebSocketImpl = WebSocket } = {}) {
    super()
    const scheme = credentials.protocol === 'https' ? 'wss' : 'ws'
    const auth = Buffer.from(`riot:${credentials.password}`).toString('base64')
    // Self-signed LCU certificate: verification is relaxed for this socket only.
    this.#ws = new WebSocketImpl(`${scheme}://127.0.0.1:${credentials.port}`, ['wamp'], {
      headers: { Authorization: `Basic ${auth}` },
      rejectUnauthorized: false,
    })

    let lastError = ''
    this.#ws.on('open', () => {
      this.#ws.send(JSON.stringify([WAMP_SUBSCRIBE, EVENT_TOPIC]))
      this.emit('open')
    })
    this.#ws.on('message', (data) => {
      const event = parseEventFrame(data.toString())
      if (event) this.emit('event', event)
    })
    this.#ws.on('error', (error) => {
      lastError = error.message
    })
    this.#ws.on('close', (code, reason) => {
      this.#finish(code, reason.toString() || lastError)
    })
  }

  /** @param {number} code @param {string} reason */
  #finish(code, reason) {
    if (this.#closed) return
    this.#closed = true
    this.emit('close', { code, reason })
  }

  close() {
    this.#ws.close()
  }
}
