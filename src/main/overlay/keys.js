/**
 * Key names the player can type in Settings (`Tab`, `Alt`, `Z`, `F3`, `Alt+I`) and the Windows
 * virtual-key codes they stand for. A combination is held when every key in it is down.
 */

/** @type {Record<string, number>} */
const NAMED = {
  tab: 0x09,
  shift: 0x10,
  ctrl: 0x11,
  control: 0x11,
  alt: 0x12,
  capslock: 0x14,
  space: 0x20,
}

const MAX_KEYS = 3

/**
 * @param {string} name  One key.
 * @returns {number | null}
 */
function codeOf(name) {
  const key = name.trim().toLowerCase()
  if (key in NAMED) return NAMED[key]
  if (/^[a-z]$/.test(key)) return key.toUpperCase().charCodeAt(0)
  if (/^[0-9]$/.test(key)) return key.charCodeAt(0)
  const f = /^f([1-9]|1[0-2])$/.exec(key)
  return f ? 0x70 + Number(f[1]) - 1 : null
}

/**
 * @param {string} text  `Tab`, `Alt+I` ...
 * @returns {number[] | null}  The key codes, or null when a name is not known (or there are too many).
 */
export function parseKeys(text) {
  const parts = String(text).split('+')
  if (parts.length === 0 || parts.length > MAX_KEYS) return null
  const codes = parts.map(codeOf)
  return codes.every((code) => code !== null) ? /** @type {number[]} */ (codes) : null
}
