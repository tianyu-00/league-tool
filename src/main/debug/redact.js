/**
 * Debug log data: what was sent and received, with anything that is a credential replaced before it
 * is kept. Names, ids and game data are kept (that is what the log is for); tokens, passwords,
 * cookies and the like are not, whatever request they came in. Long values are shortened so one
 * entry cannot fill the file.
 */

// A key whose value is never kept: `accessToken`, `idToken`, `jwt`, `mucJwtDto` (the chat login),
// `multiUserChatPassword`, `Authorization`, `cookie` ...
const SECRET_KEY = /token|jwt|password|passwd|secret|authorization|cookie|credential|api[-_]?key/i

// A token written out as text, whatever key it is under (or none: the League client pushes its
// session token as a bare string). A JWT is three dot-separated parts that start `eyJ`.
const JWT = /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g
// A Google API key written out as text (they start `AIza`).
const GOOGLE_KEY = /AIza[A-Za-z0-9_-]{20,}/g
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi

// An address (a request path or an event's uri) whose data is never kept: it is a credential.
const SECRET_PATH = /token|jwt|password|secret|credential|entitlement|authoriz|cookie/i

const MAX_DEPTH = 8
const MAX_ARRAY = 200
const MAX_STRING = 2000
/** One entry's data is cut to this many characters of JSON. */
export const MAX_DATA_CHARS = 20_000

/**
 * A copy of `value` safe to keep. Not a deep clone of exotic things: plain data only.
 *
 * @param {unknown} value
 * @param {number} [depth]
 * @returns {unknown}
 */
export function redact(value, depth = 0) {
  if (value === null || value === undefined) return value
  if (typeof value === 'string') {
    const text = value
      .replace(JWT, '[hidden]')
      .replace(GOOGLE_KEY, '[hidden]')
      .replace(BEARER, 'Bearer [hidden]')
    return text.length > MAX_STRING
      ? `${text.slice(0, MAX_STRING)}… (+${text.length - MAX_STRING} characters)`
      : text
  }
  if (typeof value !== 'object') return typeof value === 'function' ? '[function]' : value
  if (depth >= MAX_DEPTH) return '[too deep]'
  if (Buffer.isBuffer(value)) return `[${value.length} bytes]`
  if (Array.isArray(value)) {
    const items = value.slice(0, MAX_ARRAY).map((item) => redact(item, depth + 1))
    if (value.length > MAX_ARRAY) items.push(`… (+${value.length - MAX_ARRAY} more)`)
    return items
  }
  if (value instanceof Error) return { name: value.name, message: value.message }
  /** @type {Record<string, unknown>} */
  const out = {}
  for (const [key, inner] of Object.entries(value)) {
    out[key] = SECRET_KEY.test(key) ? '[hidden]' : redact(inner, depth + 1)
  }
  return out
}

/**
 * `data`, or `[hidden]` when it comes from an address that serves credentials (a token, an
 * entitlement, a password ...). For what the League client sends and receives, whose payload can be
 * a bare secret with nothing around it to recognise it by.
 *
 * @param {string} path  A request path or an event uri.
 * @param {unknown} data
 */
export function hideForPath(path, data) {
  return data !== undefined && SECRET_PATH.test(path) ? '[hidden]' : data
}

/**
 * The data of one entry as it is kept: redacted, and cut when its JSON is still too long.
 *
 * @param {unknown} data
 * @returns {unknown}  undefined when there is none.
 */
export function prepare(data) {
  if (data === undefined) return undefined
  const safe = redact(data)
  let text
  try {
    text = JSON.stringify(safe)
  } catch {
    return '[could not be written down]'
  }
  if (text === undefined || text.length <= MAX_DATA_CHARS) return safe
  return { truncated: true, size: text.length, preview: text.slice(0, MAX_DATA_CHARS) }
}
