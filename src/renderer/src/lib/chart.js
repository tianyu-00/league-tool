/** Maths for the line chart: ticks and picking the point nearest the pointer. */

/**
 * A y axis from 0 up to a round number at or above `max`, with round ticks in between.
 *
 * @param {number} max  The largest value drawn.
 * @param {number} [count]  About how many intervals to aim for.
 * @returns {{ max: number, ticks: number[] }}
 */
export function niceAxis(max, count = 4) {
  if (!(max > 0)) return { max: 1, ticks: [0, 1] }
  const raw = max / count
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? magnitude * 10
  const top = Math.ceil(max / step - 1e-9) * step
  const ticks = []
  for (let v = 0; v <= top + step / 1e6; v += step) ticks.push(Math.round(v * 1e6) / 1e6)
  return { max: top, ticks }
}

/**
 * Minute ticks along the time axis, few enough to stay readable.
 *
 * @param {number} seconds  Length of the game.
 * @param {number} [fit]  The most ticks to draw.
 * @returns {number[]}  Seconds, 0 first.
 */
export function minuteTicks(seconds, fit = 8) {
  const minutes = seconds / 60
  const step = [1, 2, 5, 10, 15, 30].find((s) => minutes / s <= fit) ?? 60
  const ticks = []
  for (let m = 0; m * 60 <= seconds + 0.5; m += step) ticks.push(m * 60)
  return ticks
}

/**
 * The index of the point whose time is closest to a time, for a crosshair.
 *
 * @param {number[]} times  Ascending.
 * @param {number} at
 */
export function nearestIndex(times, at) {
  let best = 0
  for (let i = 1; i < times.length; i++) {
    if (Math.abs(times[i] - at) < Math.abs(times[best] - at)) best = i
  }
  return best
}

/**
 * Whether labels at these heights (pixels, any order) stay at least `gap` apart.
 *
 * @param {number[]} ys
 * @param {number} gap
 */
export function labelsFit(ys, gap) {
  const sorted = [...ys].sort((a, b) => a - b)
  return sorted.every((y, i) => i === 0 || y - sorted[i - 1] >= gap)
}
