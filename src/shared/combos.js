/**
 * Combo ordering shared by the Champion info page and the in-game overlay.
 */

// '' stands for "no known tag". Best first.
const TAG_ORDER = ['god', 'strong', 'blackTech', 'entertainment', '', 'trap', 'bug']

/** Rank of a combo (lower is better): by its best known tag, else as "no tag". */
export function comboRank(/** @type {string[]} */ tags) {
  const known = tags
    .map((tag) => TAG_ORDER.indexOf(tag))
    .filter((i) => i >= 0 && TAG_ORDER[i] !== '')
  return known.length > 0 ? Math.min(...known) : TAG_ORDER.indexOf('')
}

/**
 * Combos with the best-regarded first: god tier, strong, black tech, for fun, then the combos
 * with no tag (or only tags we do not know), then traps, then bugs. The original order is kept
 * within a rank, and a combo ranks by its best tag.
 *
 * @template {{ tags: string[] }} C
 * @param {C[]} combos
 * @returns {C[]}
 */
export function sortCombos(combos) {
  return combos
    .map((combo, i) => ({ combo, i }))
    .sort((a, b) => comboRank(a.combo.tags) - comboRank(b.combo.tags) || a.i - b.i)
    .map((x) => x.combo)
}

/** The best known tag of a combo (`god` … `bug`), or null when it has none we know. */
export function bestTag(/** @type {string[]} */ tags) {
  const i = comboRank(tags)
  return TAG_ORDER[i] === '' ? null : TAG_ORDER[i]
}
