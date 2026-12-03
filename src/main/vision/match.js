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

/** Only the letters of a name written in Chinese, Japanese or Korean, without marks and digits. */
const skeleton = (/** @type {string} */ text) =>
  text.replace(/[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu, '')

/**
 * The augment a card's text names, or null when nothing is close enough or two names are equally
 * close (guessing would show the wrong augment's data). Names are also compared by their letters
 * alone, because the reader turns a row of ！ marks into digits and Latin letters ("小蜜蜂！！！"
 * read as "小蜜蜂11!"), which would count as two wrong characters.
 *
 * @template {Named} A
 * @param {string} text  As read from the card.
 * @param {A[]} augments
 * @returns {A | null}
 */
export function matchAugment(text, augments) {
  const wanted = normaliseName(text)
  if (wanted.length === 0) return null
  const wantedLetters = skeleton(wanted)
  let best = null
  let bestDistance = Infinity
  let secondDistance = Infinity
  /** @type {A[]} */
  const exact = []
  for (const augment of augments) {
    const name = normaliseName(augment.name)
    if (name.length === 0) continue
    const letters = skeleton(name)
    const distance = Math.min(
      editDistance(wanted, name),
      wantedLetters && letters ? editDistance(wantedLetters, letters) : Infinity,
    )
    if (distance === 0) exact.push(augment)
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
  if (bestDistance === 0) return pickExact(text, exact)
  const length = [...normaliseName(best.name)].length
  const allowed = length < 2 ? 0 : 1 + Math.floor(length / 4)
  return bestDistance <= allowed && secondDistance > bestDistance ? best : null
}

/**
 * Several augments can read the same once marks are stripped (罪恶快感 and 罪恶快感！ are two
 * augments). The marks the reader saw decide; with none to go on, the plain name.
 *
 * @template {Named} A
 * @param {string} text
 * @param {A[]} exact  Every augment that matches exactly (at least one).
 * @returns {A}
 */
function pickExact(text, exact) {
  if (exact.length === 1) return exact[0]
  const written = text.replace(/\s+/g, '').replace(/!/g, '！')
  return (
    exact.find((augment) => augment.name.replace(/\s+/g, '') === written) ??
    [...exact].sort((a, b) => a.name.length - b.name.length)[0]
  )
}

// How wide one character of a name is on the augment card, in pixels of the 1440 px tall layout:
// 25 to 27.4 on the sample cards (Chinese). The range is a little wider than that.
const CHAR_WIDTH = [24.5, 28.5]
const ASCII_MARK_WIDTH = [3, 14] // a space or hyphen between words
const TRAILING_MARK_WIDTH = [4, 27] // a closing ！ : its glyph sits at the left of a full cell
const FULL_WIDTH_MARKS = /[！？：，。、；·・…～“”‘’（）【】《》]/u
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u

/**
 * The width a name should have on the card, or null when that cannot be said (a name with Latin
 * letters or digits has characters of every width).
 *
 * @param {string} name
 * @returns {{ min: number, max: number } | null}
 */
export function expectedWidth(name) {
  const chars = [...name.trim()]
  let min = 0
  let max = 0
  for (const [i, char] of chars.entries()) {
    const last = i === chars.length - 1
    if (/[\p{Script=Latin}\p{N}]/u.test(char)) return null
    const [lo, hi] =
      FULL_WIDTH_MARKS.test(char) && last
        ? TRAILING_MARK_WIDTH
        : CJK.test(char) || FULL_WIDTH_MARKS.test(char)
          ? CHAR_WIDTH
          : /[\s\p{P}\p{S}]/u.test(char)
            ? ASCII_MARK_WIDTH
            : CHAR_WIDTH
    min += lo
    max += hi
  }
  return { min: min - 3, max: max + 4 }
}

/**
 * Whether text of this measured width can be this name. The text reader can only choose among
 * the characters of augment names, so it can make up two characters for a short name with a
 * thin mark (邦！ read as 坚韧); the width of the name on the card gives it away. With no usable
 * measurement, or a name whose width cannot be predicted, nothing is ruled out.
 *
 * @param {string} name
 * @param {number} measured  From `textWidth`.
 */
export function fitsWidth(name, measured) {
  if (!Number.isFinite(measured)) return true
  const range = expectedWidth(name)
  return range === null || (measured >= range.min && measured <= range.max)
}
