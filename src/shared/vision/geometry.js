/**
 * Where the augment cards are on the game's screen, and whether the augment choice is on screen.
 * Measured on a 2560x1440 window; everything scales with the window's height, and the cards are
 * centred on its width, so other resolutions follow.
 *
 * @typedef {Object} Bitmap
 * @property {Uint8Array | Buffer} data  4 bytes per pixel.
 * @property {number} width
 * @property {number} height
 * @property {'rgba' | 'bgra'} [order]  Channel order; Electron's `toBitmap()` is `bgra` on Windows.
 *
 * @typedef {{ left: number, top: number, width: number, height: number }} Region
 */

const BASE_HEIGHT = 1440
const MAX_CARDS = 5
/**
 * The two games draw the same kind of card a little differently (measured on 2560x1440, zh_CN):
 * - `pitch`: the distance between the centres of two neighbouring cards.
 * - `title`: the strip the text reader sees. Tight around the name, so the icon, the tags and the
 *   description are out of it; the reader is sensitive to this framing (a strip of 380 x 50 from
 *   568 misread 邦！ in Mayhem). Arena's name sits higher (rows 563-588) with its tag box right
 *   below (603-621), so its strip is shorter; the Mayhem strip reads garbage there.
 *
 * @typedef {'mayhem' | 'arena'} Layout
 */
const LAYOUTS = {
  mayhem: { pitch: 490, title: { top: 565, height: 55, width: 340 } },
  arena: { pitch: 472.5, title: { top: 556, height: 40, width: 380 } },
}
// Rows used to tell a card from the game behind it.
const FRAME_ROWS = [264, 270]
// Two flat dark bands inside a card: below the description, and between the icon and the name.
// The tooltip the game shows when the mouse rests on a card covers the lower part of the cards, so
// either band being intact is enough (on every sample card both are flat: spread 1, brightness 14).
const INTERIOR_BANDS = [
  [840, 880],
  [522, 556],
]
const FRAME_HALF_WIDTH = 25
const INTERIOR_HALF_WIDTH = 100

/**
 * Horizontal centres of `count` cards, in pixels.
 *
 * @param {number} width  Window width.
 * @param {number} height  Window height.
 * @param {number} count
 * @param {Layout} [layout]
 * @returns {number[]}
 */
export function cardCentres(width, height, count, layout = 'mayhem') {
  const scale = height / BASE_HEIGHT
  const { pitch } = LAYOUTS[layout]
  return Array.from({ length: count }, (_, i) =>
    Math.round(width / 2 + (i - (count - 1) / 2) * pitch * scale),
  )
}

/**
 * The strip holding a card's name.
 *
 * @param {number} width
 * @param {number} height
 * @param {number} centre  The card's centre, from `cardCentres`.
 * @param {Layout} [layout]
 * @returns {Region}
 */
export function titleRegion(width, height, centre, layout = 'mayhem') {
  const scale = height / BASE_HEIGHT
  const title = LAYOUTS[layout].title
  const w = Math.round(title.width * scale)
  return {
    left: Math.max(0, Math.round(centre - w / 2)),
    top: Math.round(title.top * scale),
    width: w,
    height: Math.round(title.height * scale),
  }
}

/**
 * Brightness (mean and spread) of a block of pixels, sampled every few pixels.
 *
 * @param {Bitmap} bitmap
 * @param {number} centre  Centre column.
 * @param {number} halfWidth
 * @param {[number, number]} rows  First and last row, in the 1440p layout.
 */
function brightness({ data, width, height, order = 'rgba' }, centre, halfWidth, rows) {
  const scale = height / BASE_HEIGHT
  const [r, b] = order === 'rgba' ? [0, 2] : [2, 0]
  const y0 = Math.round(rows[0] * scale)
  const y1 = Math.round(rows[1] * scale)
  const x0 = Math.max(0, Math.round(centre - halfWidth * scale))
  const x1 = Math.min(width - 1, Math.round(centre + halfWidth * scale))
  let sum = 0
  let sumSquares = 0
  let n = 0
  for (let y = y0; y <= y1; y += 2) {
    for (let x = x0; x <= x1; x += 3) {
      const i = (y * width + x) * 4
      const light = 0.2126 * data[i + r] + 0.7152 * data[i + 1] + 0.0722 * data[i + b]
      sum += light
      sumSquares += light * light
      n++
    }
  }
  if (n === 0) return { mean: 0, spread: 255 }
  const mean = sum / n
  return { mean, spread: Math.sqrt(Math.max(0, sumSquares / n - mean * mean)) }
}

/**
 * A card is there when its top edge is bright and its inside is the flat dark panel (the game
 * behind it is never both). A tooltip over part of the card does not hide it.
 *
 * @param {Bitmap} bitmap
 * @param {number} centre
 */
function cardAt(bitmap, centre) {
  const frame = brightness(
    bitmap,
    centre,
    FRAME_HALF_WIDTH,
    /** @type {[number, number]} */ (FRAME_ROWS),
  )
  if (frame.mean < 80) return false
  return INTERIOR_BANDS.some((rows) => {
    const inside = brightness(
      bitmap,
      centre,
      INTERIOR_HALF_WIDTH,
      /** @type {[number, number]} */ (rows),
    )
    return inside.mean < 35 && inside.spread < 10
  })
}

/**
 * How many augment cards are on screen: 0 when the choice is not showing. The cards are always
 * centred, so the answer is the largest count whose card positions all hold a card.
 *
 * @param {Bitmap} bitmap
 * @param {Layout} [layout]
 * @returns {number}
 */
export function countCards(bitmap, layout = 'mayhem') {
  if (bitmap.width < 640 || bitmap.height < 360) return 0
  for (let count = MAX_CARDS; count >= 1; count--) {
    const centres = cardCentres(bitmap.width, bitmap.height, count, layout)
    if (centres.every((centre) => cardAt(bitmap, centre))) return count
  }
  return 0
}

// The fingerprint of one card's name strip: this many cells across and down.
const SIGNATURE_COLS = 48
const SIGNATURE_ROWS = 2
const SIGNATURE_CELLS = SIGNATURE_COLS * SIGNATURE_ROWS
/** Mean brightness difference per cell above which a card's name counts as changed. */
const SIGNATURE_THRESHOLD = 1.5

/**
 * A fingerprint of the name strips, to tell when the cards changed (a reroll) without reading them
 * again: each card's strip is reduced to a grid of brightness values, `SIGNATURE_CELLS` per card.
 *
 * @param {Bitmap} bitmap
 * @param {number} count
 * @param {Layout} [layout]
 * @returns {number[]}
 */
export function nameSignature(bitmap, count, layout = 'mayhem') {
  const scale = bitmap.height / BASE_HEIGHT
  const out = []
  for (const centre of cardCentres(bitmap.width, bitmap.height, count, layout)) {
    const region = titleRegion(bitmap.width, bitmap.height, centre, layout)
    const cellWidth = region.width / SIGNATURE_COLS
    const cellHeight = region.height / SIGNATURE_ROWS
    for (let row = 0; row < SIGNATURE_ROWS; row++) {
      const top = (region.top + row * cellHeight) / scale
      for (let col = 0; col < SIGNATURE_COLS; col++) {
        const x = region.left + col * cellWidth + cellWidth / 2
        const { mean } = brightness(
          bitmap,
          x,
          cellWidth / 2 / scale,
          /** @type {[number, number]} */ ([top, top + cellHeight / scale]),
        )
        out.push(Math.round(mean))
      }
    }
  }
  return out
}

/**
 * @param {number[]} a
 * @param {number[]} b
 * @returns {boolean} At least one card's name differs between the two fingerprints.
 */
export function signatureChanged(a, b) {
  if (a.length !== b.length) return true
  for (let start = 0; start < a.length; start += SIGNATURE_CELLS) {
    let total = 0
    for (let i = start; i < start + SIGNATURE_CELLS; i++) total += Math.abs(a[i] - b[i])
    if (total / SIGNATURE_CELLS > SIGNATURE_THRESHOLD) return true
  }
  return false
}

// Columns with at least this many bright pixels hold text (a stray sparkle does not), and text
// separated by more than this many 1440p pixels is not the same line.
const TEXT_COLUMN_PIXELS = 4
const TEXT_GAP = 40

/**
 * How wide the name in a name strip is, in pixels of the 1440 px tall layout: the widest run of
 * bright columns (the card behind the text is dark; glows and sparkles on the rarer cards are
 * set apart from the name and left out). The width tells how many characters the name has, which
 * catches a reading that made up or dropped characters. 0 when there is no text.
 *
 * @param {Bitmap} bitmap
 * @param {Region} region  The name strip, from `titleRegion`.
 * @returns {number}
 */
export function textWidth({ data, width, height, order = 'rgba' }, region) {
  const [r, b] = order === 'rgba' ? [0, 2] : [2, 0]
  const scale = height / BASE_HEIGHT
  const x0 = Math.max(0, region.left)
  const x1 = Math.min(width - 1, region.left + region.width - 1)
  const y0 = Math.max(0, region.top)
  const y1 = Math.min(height - 1, region.top + region.height - 1)
  const maxGap = TEXT_GAP * scale
  let best = 0
  let first = -1
  let last = -1
  const close = () => {
    if (first >= 0) best = Math.max(best, last - first + 1)
    first = -1
  }
  for (let x = x0; x <= x1; x++) {
    let bright = 0
    for (let y = y0; y <= y1; y++) {
      const i = (y * width + x) * 4
      if (0.2126 * data[i + r] + 0.7152 * data[i + 1] + 0.0722 * data[i + b] > 150) bright++
    }
    if (bright < TEXT_COLUMN_PIXELS) continue
    if (first >= 0 && x - last > maxGap) close()
    if (first < 0) first = x
    last = x
  }
  close()
  return best / scale
}
