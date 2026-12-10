/** @typedef {import('./types.js').ArammayhemCombo} ArammayhemCombo */
/** @typedef {import('./types.js').MayhemCombo} MayhemCombo */

/**
 * The client's own lists, as the game-data service reads them.
 *
 * @typedef {Object} Catalogue
 * @property {{ id: number, nameId: string, name: string }[]} augments  Mayhem augments only (ids
 *   1000+): the client id, the internal name (`ARAM_Quest_SteelYourHeart`) and the name in the
 *   client's language.
 * @property {{ id: number, alias: string }[]} champions  `alias` is Riot's champion key
 *   (`TahmKench`).
 */

/** Case, spacing and punctuation never decide a match. */
const normalise = (/** @type {string} */ text) =>
  text
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]+/gu, '')

/**
 * A matcher from the site's augments to the client's ids. An augment matches by name when one of
 * the site's names (it has seven languages) equals the client's name for exactly one augment,
 * whatever language the client uses; failing that, by the client's internal name, which is the
 * site's slug (`quest_steel_your_heart`) for quest augments whose displayed names differ.
 *
 * @param {Catalogue['augments']} augments
 * @returns {(augment: { slug: string, names: Record<string, string> }) => number | null}
 */
export function createAugmentMatcher(augments) {
  /** @type {Map<string, number[]>} */
  const byName = new Map()
  /** @type {Map<string, number[]>} */
  const byNameId = new Map()
  /** @param {Map<string, number[]>} map @param {string} key @param {number} id */
  const add = (map, key, id) => {
    if (!key) return
    const ids = map.get(key)
    if (!ids) map.set(key, [id])
    else if (!ids.includes(id)) ids.push(id)
  }
  for (const augment of augments) {
    add(byName, normalise(augment.name), augment.id)
    add(byNameId, normalise(augment.nameId.replace(/^ARAM_/i, '')), augment.id)
  }

  /** @type {Map<string, number | null>} */
  const resolved = new Map()
  return (augment) => {
    const known = resolved.get(augment.slug)
    if (known !== undefined) return known
    const named = new Set(
      Object.values(augment.names).flatMap((name) => byName.get(normalise(name)) ?? []),
    )
    let id = named.size === 1 ? [...named][0] : null
    if (id === null) {
      const internal = byNameId.get(normalise(augment.slug))
      if (internal?.length === 1) id = internal[0]
    }
    resolved.set(augment.slug, id)
    return id
  }
}

/**
 * Match arammayhem.com combos to the client's champion and augment ids. A combo with any champion
 * or augment that does not match is dropped (the client may not have it yet, or no longer), and
 * counted.
 *
 * @param {ArammayhemCombo[]} combos
 * @param {Catalogue} catalogue
 * @returns {{ combos: MayhemCombo[], dropped: number }}
 */
export function mapCombos(combos, catalogue) {
  const resolve = createAugmentMatcher(catalogue.augments)
  const champions = new Map(catalogue.champions.map((c) => [normalise(c.alias), c.id]))

  /** @type {MayhemCombo[]} */
  const mapped = []
  let dropped = 0
  for (const combo of combos) {
    const championId = champions.get(normalise(combo.championKey))
    const augmentIds = combo.augments.map(resolve)
    if (championId === undefined || augmentIds.some((id) => id === null)) {
      dropped++
      continue
    }
    mapped.push({
      id: combo.id,
      slug: combo.slug,
      championId,
      augmentIds: /** @type {number[]} */ (augmentIds),
      tags: combo.tags,
      url: combo.url,
    })
  }
  return { combos: mapped, dropped }
}

/**
 * Match the players' combos to the client's ids; ones that do not match are left out. Most
 * upvoted first.
 *
 * @param {import('./types.js').ArammayhemCommunityCombo[]} combos
 * @param {Catalogue} catalogue
 * @returns {MayhemCombo[]}
 */
export function mapCommunityCombos(combos, catalogue) {
  const resolve = createAugmentMatcher(catalogue.augments)
  const champions = new Map(catalogue.champions.map((c) => [normalise(c.alias), c.id]))
  return combos
    .flatMap((combo) => {
      const championId = champions.get(normalise(combo.championKey))
      const augmentIds = combo.augments.map(resolve)
      if (championId === undefined || augmentIds.some((id) => id === null)) return []
      return [
        {
          id: `community:${combo.id}`,
          source: /** @type {const} */ ('community'),
          slug: combo.id,
          title: combo.name,
          upvotes: combo.upvotes,
          championId,
          augmentIds: /** @type {number[]} */ (augmentIds),
          tags: [],
          url: combo.url,
          note: combo.description,
        },
      ]
    })
    .sort((a, b) => b.upvotes - a.upvotes)
}
