// Synthetic League screens for the vision tests: a dark noisy game and, when asked, augment cards
// laid out the way the real ones are (see geometry.js). No real screenshots are committed.
import { cardCentres } from '@shared/vision/geometry.js'

/**
 * @param {{ cards?: number, seed?: number, width?: number, height?: number, order?: 'rgba' | 'bgra' }} [options]
 *   seed: changes what is "written" on the cards, as a different offer would.
 * @returns {import('./geometry.js').Bitmap}
 */
export function makeScreen({
  cards = 0,
  seed = 1,
  width = 2560,
  height = 1440,
  order = 'rgba',
} = {}) {
  const scale = height / 1440
  const data = new Uint8Array(width * height * 4)
  let noise = 12345
  for (let i = 0; i < data.length; i += 4) {
    noise = (noise * 1103515245 + 12345) & 0x7fffffff
    const v = 25 + (noise % 50) // a textured, dim game scene
    data[i] = data[i + 1] = data[i + 2] = v
    data[i + 3] = 255
  }
  const fill = (x0, y0, x1, y1, value) => {
    for (let y = Math.round(y0 * scale); y < Math.round(y1 * scale); y++) {
      for (let x = Math.round(x0); x < Math.round(x1); x++) {
        const i = (y * width + x) * 4
        data[i] = data[i + 1] = data[i + 2] = value
      }
    }
  }
  for (const [n, centre] of cardCentres(width, height, cards).entries()) {
    const half = 212 * scale
    fill(centre - half, 262, centre + half, 958, 14) // the dark panel
    fill(centre - half, 262, centre + half, 274, 240) // its bright top edge
    // The name: a few bright blocks whose positions depend on the card and the seed.
    for (let k = 0; k < 6; k++) {
      const x = centre - 80 * scale + ((seed * 31 + n * 17 + k * 29) % 150) * scale
      fill(x, 578, x + 12 * scale, 606, 235)
    }
  }
  return { data, width, height, order: 'rgba' === order ? undefined : order }
}
