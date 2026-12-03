/**
 * Pure helpers for the ARAM: Mayhem page: grouping augments by rarity, labels and colours.
 *
 * @typedef {{ id: number, tier: number, score: number, pickRate: number,
 *   rarity: 'silver' | 'gold' | 'prismatic' | null }} MayhemAugment
 */

/** The three augment rarities, in the order the client shows them. */
export const RARITIES = /** @type {const} */ ([
  { id: 'silver', label: 'Silver', text: 'text-rarity-silver' },
  { id: 'gold', label: 'Gold', text: 'text-rarity-gold' },
  { id: 'prismatic', label: 'Prismatic', text: 'text-rarity-prismatic' },
])

/** Border around an augment icon, in its rarity's colour. */
export const RARITY_RING = {
  silver: 'ring-1 ring-rarity-silver',
  gold: 'ring-1 ring-rarity-gold',
  prismatic: 'ring-1 ring-rarity-prismatic',
}

/**
 * An augment list split by rarity, each column best first and cut to `limit`. Augments without
 * a rarity (event augments, or ids the client does not know) belong to no column.
 *
 * @param {MayhemAugment[]} augments  Best first, as the service returns them.
 * @param {number} limit
 * @returns {{ rarity: (typeof RARITIES)[number], total: number, shown: MayhemAugment[] }[]}
 */
export function groupAugments(augments, limit) {
  return RARITIES.map((rarity) => {
    const all = augments.filter((a) => a.rarity === rarity.id)
    return { rarity, total: all.length, shown: all.slice(0, limit) }
  })
}

/**
 * Which champion the Mayhem page shows. In a Mayhem champion select the page follows the
 * player's champion: when it changes (the first assignment, a bench swap, a trade) it is shown.
 * Picking another champion by hand sticks until the champion in champion select changes again,
 * and the last champion stays shown after the champion select ends. Returns the same object when
 * nothing changed.
 *
 * @param {{ selected: number | null, seen: number | null }} state  `seen`: the champion last
 *   followed (null outside a Mayhem champion select).
 * @param {number | null} following  The player's champion now, or null when not following.
 */
export function followChampion(state, following) {
  if (following === state.seen) return state
  return { selected: following ?? state.selected, seen: following }
}

/** OP.GG's augment tiers run from 0 (best, "OP") to 5. */
export const augmentTierLabel = (/** @type {number} */ tier) => (tier === 0 ? 'OP' : String(tier))

/** Colours for an augment's tier chip: the top tiers stand out. */
export function augmentTierClass(/** @type {number} */ tier) {
  if (tier === 0) return 'bg-accent text-on-accent'
  if (tier <= 2) return 'bg-ok/20 text-ok'
  return 'bg-raised text-fg-muted'
}

/** arammayhem.com's editorial combo tags. Unknown tags still show, as their own text. */
const COMBO_TAGS = {
  god: { label: 'God tier', className: 'bg-accent/20 text-accent' },
  strong: { label: 'Strong', className: 'bg-ok/20 text-ok' },
  blackTech: { label: 'Black tech', className: 'bg-warn/20 text-warn' },
  entertainment: { label: 'For fun', className: 'bg-raised text-fg-soft' },
  trap: { label: 'Trap', className: 'bg-danger/20 text-danger' },
  bug: { label: 'Bug', className: 'bg-danger/20 text-danger' },
}

/** @param {string} tag */
export function comboTag(tag) {
  return Object.hasOwn(COMBO_TAGS, tag)
    ? COMBO_TAGS[/** @type {keyof typeof COMBO_TAGS} */ (tag)]
    : { label: tag, className: 'bg-raised text-fg-soft' }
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
  // '' stands for "no known tag".
  const order = ['god', 'strong', 'blackTech', 'entertainment', '', 'trap', 'bug']
  const rank = (/** @type {C} */ combo) => {
    const known = combo.tags
      .map((tag) => order.indexOf(tag))
      .filter((i) => i >= 0 && order[i] !== '')
    return known.length > 0 ? Math.min(...known) : order.indexOf('')
  }
  return combos
    .map((combo, i) => ({ combo, i }))
    .sort((a, b) => rank(a.combo) - rank(b.combo) || a.i - b.i)
    .map((x) => x.combo)
}

/** 0.0512 -> "5.1%" */
export const percent = (/** @type {number | null} */ rate) =>
  rate === null ? '–' : `${(rate * 100).toFixed(1)}%`

/**
 * The champions that match what the player typed, by name in the client's language or the English
 * key, ignoring case and spaces. Names that start with the text come first, then the rest, each
 * in the order given. An empty text matches everyone.
 *
 * @param {number[]} ids  In the order to list them.
 * @param {Record<number, string>} names
 * @param {Record<number, string>} aliases
 * @param {string} query
 * @returns {number[]}
 */
export function searchChampions(ids, names, aliases, query) {
  const squash = (/** @type {string} */ text) => text.toLowerCase().replace(/[\s'’.&-]/g, '')
  const wanted = squash(query)
  if (!wanted) return ids
  const starts = []
  const contains = []
  for (const id of ids) {
    const forms = [squash(names[id] ?? ''), squash(aliases[id] ?? '')]
    if (forms.some((form) => form.startsWith(wanted))) starts.push(id)
    else if (forms.some((form) => form.includes(wanted))) contains.push(id)
  }
  return [...starts, ...contains]
}
