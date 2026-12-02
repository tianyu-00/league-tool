const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })

/**
 * @param {number} ms  ms since epoch
 * @param {number} [now]
 * @returns {string} e.g. `5 minutes ago`, `yesterday`, `3 weeks ago`
 */
export function timeAgo(ms, now = Date.now()) {
  const seconds = Math.round((ms - now) / 1000)
  const steps = [
    [60, 'second'],
    [60, 'minute'],
    [24, 'hour'],
    [7, 'day'],
    [4.345, 'week'],
    [12, 'month'],
    [Infinity, 'year'],
  ]
  let value = seconds
  for (const [size, unit] of steps) {
    if (Math.abs(value) < size) return relative.format(Math.round(value), /** @type {any} */ (unit))
    value /= size
  }
  return ''
}

/**
 * @param {number} seconds
 * @returns {string} e.g. `21:05`
 */
export function duration(seconds) {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/**
 * @param {{ kills: number, deaths: number, assists: number }} p
 * @returns {string} e.g. `6.00` or `Perfect`
 */
export function kdaRatio({ kills, deaths, assists }) {
  if (deaths === 0) return kills + assists > 0 ? 'Perfect' : '0.00'
  return ((kills + assists) / deaths).toFixed(2)
}

/** @param {number} n  e.g. 12450 -> `12.5k` */
export function compact(n) {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n)
}
