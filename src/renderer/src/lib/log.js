/**
 * Helpers for the Log page: what the sources are called, filtering and searching the entries, and
 * turning entries into text to copy.
 *
 * @typedef {import('../../../main/debug/logger.js').LogEntry} LogEntry
 */

/** The sources of an entry, in the order the filter chips show them, with the words for them. */
export const SOURCES = /** @type {const} */ ([
  { id: 'lcu', label: 'Client', hint: 'Requests to the League client' },
  { id: 'lcu-event', label: 'Events', hint: 'What the League client pushed' },
  { id: 'auto', label: 'Automations', hint: 'Why an automation did or did not act' },
  { id: 'ipc', label: 'Page', hint: 'What the app’s page asked for' },
  { id: 'remote', label: 'Remote', hint: 'GitHub, OP.GG, Riot’s servers, the game itself' },
  { id: 'app', label: 'App', hint: 'Debug mode and the client connection' },
])

/** @param {string} id */
export const sourceLabel = (id) => SOURCES.find((s) => s.id === id)?.label ?? id

// The text of an entry's data, kept per entry: searching types a letter at a time.
/** @type {WeakMap<object, string>} */
const searchable = new WeakMap()

/** @param {LogEntry} entry */
function haystack(entry) {
  let text = searchable.get(entry)
  if (text === undefined) {
    text =
      `${entry.message} ${entry.data === undefined ? '' : JSON.stringify(entry.data)}`.toLowerCase()
    searchable.set(entry, text)
  }
  return text
}

/**
 * @param {LogEntry[]} entries
 * @param {{ sources?: ReadonlySet<string>, level?: 'all' | 'warn' | 'error', text?: string }} filter
 *   sources: none chosen means every source. level `warn`: warnings and errors; `error`: errors.
 *   text: part of the message or of the data, any case.
 * @returns {LogEntry[]}
 */
export function filterEntries(entries, { sources, level = 'all', text = '' }) {
  const needle = text.trim().toLowerCase()
  return entries.filter((entry) => {
    if (sources && sources.size > 0 && !sources.has(entry.source)) return false
    if (level === 'warn' && entry.level === 'info') return false
    if (level === 'error' && entry.level !== 'error') return false
    return needle === '' || haystack(entry).includes(needle)
  })
}

/** @param {number} ms  Milliseconds since 1970. @returns {string} `14:03:07.042`, local time. */
export function clockTime(ms) {
  const d = new Date(ms)
  const two = (/** @type {number} */ n) => String(n).padStart(2, '0')
  return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, '0')}`
}

/** @param {LogEntry} entry */
export function entryToText(entry) {
  const head = `${clockTime(entry.at)}  ${sourceLabel(entry.source).padEnd(11)} ${entry.level.padEnd(5)} ${entry.message}`
  if (entry.data === undefined) return head
  const body = JSON.stringify(entry.data, null, 2).replace(/^/gm, '    ')
  return `${head}\n${body}`
}

/** @param {LogEntry[]} entries */
export const entriesToText = (entries) => entries.map(entryToText).join('\n')

/**
 * The entries with the newest batch added, keeping the newest `max`.
 *
 * @param {LogEntry[]} current
 * @param {LogEntry[]} batch
 * @param {number} [max]
 */
export function appendEntries(current, batch, max = 3000) {
  const all = current.length === 0 ? batch : [...current, ...batch]
  return all.length > max ? all.slice(all.length - max) : all
}
