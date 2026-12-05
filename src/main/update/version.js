/**
 * `v1.2.3`, `1.2.3` or `1.2.3-beta.1` as `[1, 2, 3]`; null when it is not a version.
 *
 * @param {unknown} text
 * @returns {[number, number, number] | null}
 */
export function parseVersion(text) {
  if (typeof text !== 'string') return null
  const match = /^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})(?:[-+][0-9A-Za-z.-]*)?$/.exec(text.trim())
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null
}

/**
 * Whether `latest` is a higher version than `current`. Anything that is not a version is not newer.
 *
 * @param {unknown} latest
 * @param {unknown} current
 */
export function isNewer(latest, current) {
  const a = parseVersion(latest)
  const b = parseVersion(current)
  if (!a || !b) return false
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i]
  }
  return false
}
