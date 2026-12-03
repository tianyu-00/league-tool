/**
 * Turning the text read from a card into an augment. The reading is imperfect (a rare character
 * can come out as another), so the text is compared with every augment name and the closest one
 * is taken, but only when it is clearly the closest.
 *
 * @typedef {{ id: number, name: string }} Named
 */

/** Keeps letters, digits and CJK characters; the rest (stray frame marks, punctuation) is noise. */
export const normaliseName = (/** @type {string} */ text) =>
  text
    .toLowerCase()
    .replace(
      /[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{L}\p{N}]/gu,
      '',
    )

/**
 * Number of single-character edits between two strings.
 *
 * @param {string} a
 * @param {string} b
 */
export function editDistance(a, b) {
  const x = [...a]
  const y = [...b]
  let previous = Array.from({ length: y.length + 1 }, (_, j) => j)
  for (let i = 1; i <= x.length; i++) {
    const row = [i]
    for (let j = 1; j <= y.length; j++) {
      row[j] = Math.min(
        previous[j] + 1,
        row[j - 1] + 1,
        previous[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1),
      )
    }
    previous = row
  }
  return previous[y.length]
}

/**
 * The augment a card's text names, or null when nothing is close enough or two names are equally
 * close (guessing would show the wrong augment's data).
 *
 * @template {Named} A
 * @param {string} text  As read from the card.
 * @param {A[]} augments
 * @returns {A | null}
 */
export function matchAugment(text, augments) {
  const wanted = normaliseName(text)
  if (wanted.length === 0) return null
  let best = null
  let bestDistance = Infinity
  let secondDistance = Infinity
  for (const augment of augments) {
    const name = normaliseName(augment.name)
    if (name.length === 0) continue
    const distance = editDistance(wanted, name)
    if (distance < bestDistance) {
      secondDistance = bestDistance
      best = augment
      bestDistance = distance
    } else if (distance < secondDistance) {
      secondDistance = distance
    }
  }
  if (!best) return null
  // An exact reading is always right. Otherwise allow about a quarter of the name to be wrong,
  // and only when the runner-up is further away. A one-character name (邦！) must be exact: a
  // garbled one- or two-character reading is "one edit away" from it and would match.
  if (bestDistance === 0) return best
  const length = [...normaliseName(best.name)].length
  const allowed = length < 2 ? 0 : 1 + Math.floor(length / 4)
  return bestDistance <= allowed && secondDistance > bestDistance ? best : null
}
