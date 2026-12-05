import { EventEmitter } from 'node:events'
import { appendFile, mkdir, rename, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { prepare } from './redact.js'

/**
 * @typedef {'lcu' | 'lcu-event' | 'auto' | 'ipc' | 'remote' | 'app'} LogSource
 *   lcu: a request to the League client. lcu-event: something the client pushed. auto: why an
 *   automation did or did not act. ipc: a call from the app's page. remote: GitHub, OP.GG, Riot's
 *   servers. app: debug mode itself and other notes.
 *
 * @typedef {Object} LogEntry
 * @property {number} id  Rises with every entry of this run.
 * @property {number} at  Milliseconds since 1970.
 * @property {LogSource} source
 * @property {'info' | 'warn' | 'error'} level
 * @property {string} message  One line.
 * @property {unknown} [data]  What was sent and received, redacted (see ./redact.js).
 */

const FILE = 'debug.log'

/**
 * The debug log. It records only while `enabled()` says so (the debug mode setting): with it off,
 * `record` does nothing at all, so nothing is built, kept or written. Entries are kept in memory
 * for the Log page (the last `ringSize`) and appended, one JSON object per line, to
 * `<dir>/debug.log`, which rotates (`debug.1.log` ...) at `maxFileBytes`, keeping `maxFiles`.
 * A file that cannot be written never breaks the app; the page still has the entries.
 *
 * @param {{
 *   dir: string,
 *   enabled: () => boolean,
 *   now?: () => number,
 *   ringSize?: number,
 *   maxFileBytes?: number,
 *   maxFiles?: number,
 * }} options
 */
export function createDebugLog({
  dir,
  enabled,
  now = Date.now,
  ringSize = 3000,
  maxFileBytes = 5 * 1024 * 1024,
  maxFiles = 5,
}) {
  const emitter = new EventEmitter()
  emitter.setMaxListeners(20)
  /** @type {LogEntry[]} */
  let ring = []
  let seq = 0
  // The file's size as far as this run knows it, so each write needs no `stat`.
  let size = /** @type {number | null} */ (null)
  /** @type {Promise<void>} */
  let writing = Promise.resolve()
  let warned = false

  const path = (/** @type {number} */ n) => join(dir, n === 0 ? FILE : `debug.${n}.log`)

  async function rotate() {
    await rm(path(maxFiles - 1), { force: true })
    for (let n = maxFiles - 2; n >= 0; n--) {
      await rename(path(n), path(n + 1)).catch(() => {})
    }
    size = 0
  }

  /** @param {string} line */
  async function write(line) {
    await mkdir(dir, { recursive: true })
    if (size === null)
      size = await stat(path(0)).then(
        (s) => s.size,
        () => 0,
      )
    if (size > 0 && size + line.length > maxFileBytes) await rotate()
    await appendFile(path(0), line, 'utf8')
    size += Buffer.byteLength(line)
  }

  return {
    /** Whether anything is being recorded right now. */
    isOn: () => enabled(),

    /**
     * @param {{ source: LogSource, message: string, level?: 'info' | 'warn' | 'error', data?: unknown }} entry
     * @param {{ force?: boolean }} [options]  force: record even when off (the "debug mode is now
     *   off" note, written as it is switched off).
     */
    record({ source, message, level = 'info', data }, { force = false } = {}) {
      if (!force && !enabled()) return
      /** @type {LogEntry} */
      const entry = { id: ++seq, at: now(), source, level, message }
      const prepared = prepare(data)
      if (prepared !== undefined) entry.data = prepared
      ring.push(entry)
      if (ring.length > ringSize) ring = ring.slice(ring.length - ringSize)
      emitter.emit('entry', entry)
      const line = `${JSON.stringify(entry)}\n`
      writing = writing
        .then(() => write(line))
        .catch((error) => {
          if (!warned) {
            warned = true
            console.warn(`Could not write the debug log: ${error?.message ?? error}`)
          }
        })
    },

    /** @returns {LogEntry[]} The entries of this run still held, oldest first. */
    entries: () => ring.slice(),

    /** Empty the page's list (the files are kept). */
    clear() {
      ring = []
      emitter.emit('clear')
    },

    /** @param {(entry: LogEntry) => void} listener @returns {() => void} */
    onEntry(listener) {
      emitter.on('entry', listener)
      return () => emitter.off('entry', listener)
    },

    /** @param {() => void} listener @returns {() => void} */
    onClear(listener) {
      emitter.on('clear', listener)
      return () => emitter.off('clear', listener)
    },

    /** The folder with the log files. */
    dir,

    /** Resolves once everything recorded so far is on disk. */
    flush: () => writing,
  }
}

/** @typedef {ReturnType<typeof createDebugLog>} DebugLog */
