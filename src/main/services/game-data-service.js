/** @typedef {import('../lcu/client.js').LcuClient} LcuClient */

/**
 * Lists from the client's game data, mapping ids to names (in the client's language) and icon
 * paths. Loaded from the LCU on first use and kept until reset (the lists only change with a
 * patch or a client restart). A failed load is not cached, so it is retried next time.
 *
 * @typedef {'item' | 'summoner-spell' | 'rune' | 'rune-style' | 'augment' | 'champion' | 'queue'}
 *   GameDataKind
 * @typedef {'silver' | 'gold' | 'prismatic'} AugmentRarity
 * @typedef {{
 *   name: string,
 *   iconPath: string | null,
 *   rarity?: AugmentRarity | null,
 *   nameId?: string,
 *   alias?: string,
 *   gameModes?: string[],
 *   price?: number,
 *   final?: boolean,
 * }} GameDataEntry
 *   rarity: augments only; null for others such as event augments.
 *   price, final: items only: the full price, and whether it is a finished item that can be bought
 *   (no component of anything, not a champion's own or an enchantment).
 *   nameId: augments only, the internal name (`ARAM_Quest_SteelYourHeart`).
 *   alias: champions only, Riot's champion key (`TahmKench`).
 *   gameModes: summoner spells only, the modes the spell can be picked in (`KIWI` is Mayhem).
 */

const ASSET_PREFIX = '/lol-game-data/assets/'

/** The client's augment rarities (`rarity` in cherry-augments.json). */
const RARITIES = /** @type {Record<string, AugmentRarity>} */ ({
  kSilver: 'silver',
  kGold: 'gold',
  kPrismatic: 'prismatic',
})

/**
 * `name`: the field holding the display name, or several to try in order (first non-empty wins).
 *
 * @type {Record<GameDataKind, { path: string, entries: (json: any) => any[], name: string | string[], icon: string | null }>}
 */
const LISTS = {
  item: { path: `${ASSET_PREFIX}v1/items.json`, entries: (j) => j, name: 'name', icon: 'iconPath' },
  'summoner-spell': {
    path: `${ASSET_PREFIX}v1/summoner-spells.json`,
    entries: (j) => j,
    name: 'name',
    icon: 'iconPath',
  },
  rune: { path: `${ASSET_PREFIX}v1/perks.json`, entries: (j) => j, name: 'name', icon: 'iconPath' },
  'rune-style': {
    path: `${ASSET_PREFIX}v1/perkstyles.json`,
    entries: (j) => j?.styles,
    name: 'name',
    icon: 'iconPath',
  },
  augment: {
    path: `${ASSET_PREFIX}v1/cherry-augments.json`,
    entries: (j) => j,
    name: 'nameTRA',
    icon: 'augmentSmallIconPath',
  },
  champion: {
    path: `${ASSET_PREFIX}v1/champion-summary.json`,
    entries: (j) => j,
    name: 'name',
    icon: 'squarePortraitPath',
  },
  // A queue's name can be shared (Normal Draft and Normal Blind are both "Normal" in some
  // languages); the description names the exact mode.
  queue: {
    path: '/lol-game-queues/v1/queues',
    entries: (j) => j,
    name: ['description', 'name'],
    icon: null,
  },
}

/**
 * Turn a raw list into id -> entry. Entries without a numeric id are skipped; icon paths outside
 * the game-data assets are dropped so they can never be used to reach other LCU endpoints.
 *
 * @param {GameDataKind} kind
 * @param {unknown} json
 * @returns {Map<number, GameDataEntry>}
 */
export function parseList(kind, json) {
  const spec = LISTS[kind]
  const map = new Map()
  const entries = spec.entries(json)
  if (!Array.isArray(entries)) return map
  for (const raw of entries) {
    const id = Number(raw?.id)
    if (!Number.isInteger(id) || id <= 0) continue
    const fields = Array.isArray(spec.name) ? spec.name : [spec.name]
    const name =
      fields
        .map((field) => (typeof raw[field] === 'string' ? raw[field].trim() : ''))
        .find(Boolean) ?? ''
    const icon = spec.icon ? raw[spec.icon] : null
    const iconPath =
      typeof icon === 'string' && icon.startsWith(ASSET_PREFIX) && !icon.includes('..')
        ? icon
        : null
    if (kind === 'augment') {
      map.set(id, {
        name,
        iconPath,
        rarity: Object.hasOwn(RARITIES, raw.rarity) ? RARITIES[raw.rarity] : null,
        nameId: typeof raw.augmentNameId === 'string' ? raw.augmentNameId : '',
      })
    } else if (kind === 'champion') {
      map.set(id, { name, iconPath, alias: typeof raw.alias === 'string' ? raw.alias : '' })
    } else if (kind === 'summoner-spell') {
      const modes = Array.isArray(raw.gameModes) ? raw.gameModes : []
      map.set(id, { name, iconPath, gameModes: modes.filter((m) => typeof m === 'string') })
    } else if (kind === 'item') {
      const price = Number(raw.priceTotal)
      map.set(id, {
        name,
        iconPath,
        price: Number.isFinite(price) ? price : 0,
        final:
          raw.inStore === true &&
          Array.isArray(raw.to) &&
          raw.to.length === 0 &&
          price >= 900 &&
          id < 100000 &&
          !raw.requiredChampion &&
          raw.isEnchantment !== true,
      })
    } else {
      map.set(id, { name, iconPath })
    }
  }
  return map
}

/**
 * @param {{ lcu: Pick<LcuClient, 'get'> }} deps
 */
export function createGameDataService({ lcu }) {
  /** @type {Map<GameDataKind, Promise<Map<number, GameDataEntry>>>} */
  const lists = new Map()
  let generation = 0

  /**
   * @param {GameDataKind} kind
   * @returns {Promise<Map<number, GameDataEntry>>}
   */
  function list(kind) {
    let pending = lists.get(kind)
    if (!pending) {
      const started = generation
      pending = lcu.get(LISTS[kind].path).then(
        (json) => parseList(kind, json),
        (error) => {
          // Not cached: drop the failed promise so the next call retries.
          if (started === generation) lists.delete(kind)
          throw error
        },
      )
      lists.set(kind, pending)
    }
    return pending
  }

  return {
    /**
     * Icon path for an id, or null (unknown id, list unavailable, or no icon).
     *
     * @param {GameDataKind} kind
     * @param {number} id
     * @returns {Promise<string | null>}
     */
    async iconPath(kind, id) {
      try {
        return (await list(kind)).get(id)?.iconPath ?? null
      } catch {
        return null
      }
    },

    /**
     * Names for every id of a kind, in the client's language. Empty when the list is unavailable.
     *
     * @param {GameDataKind} kind
     * @returns {Promise<Record<number, string>>}
     */
    async names(kind) {
      try {
        const map = await list(kind)
        return Object.fromEntries([...map].map(([id, entry]) => [id, entry.name]))
      } catch {
        return {}
      }
    },

    /**
     * The finished items that can be bought, with their price, in the client's language. Empty when
     * the list is unavailable.
     *
     * @returns {Promise<{ id: number, name: string, price: number }[]>}
     */
    async itemCatalog() {
      try {
        return [...(await list('item'))]
          .filter(([, entry]) => entry.final && entry.name)
          .map(([id, entry]) => ({ id, name: entry.name, price: entry.price ?? 0 }))
      } catch {
        return []
      }
    },

    /**
     * Each augment's rarity, for augments that have one. Empty when the list is unavailable.
     *
     * @returns {Promise<Record<number, AugmentRarity>>}
     */
    async augmentRarities() {
      try {
        const map = await list('augment')
        return Object.fromEntries(
          [...map].filter(([, entry]) => entry.rarity).map(([id, entry]) => [id, entry.rarity]),
        )
      } catch {
        return {}
      }
    },

    /**
     * Every augment with its internal name, name in the client's language and rarity. Empty when
     * the list is unavailable.
     *
     * @returns {Promise<{ id: number, nameId: string, name: string, rarity: AugmentRarity | null }[]>}
     */
    async augments() {
      try {
        return [...(await list('augment'))].map(([id, entry]) => ({
          id,
          nameId: entry.nameId ?? '',
          name: entry.name,
          rarity: entry.rarity ?? null,
        }))
      } catch {
        return []
      }
    },

    /**
     * Every champion with Riot's champion key. Empty when the list is unavailable.
     *
     * @returns {Promise<{ id: number, alias: string }[]>}
     */
    async champions() {
      try {
        return [...(await list('champion'))]
          .filter(([, entry]) => entry.alias)
          .map(([id, entry]) => ({ id, alias: /** @type {string} */ (entry.alias) }))
      } catch {
        return []
      }
    },

    /**
     * Ids of the summoner spells that can be picked in a game mode (`KIWI` is ARAM: Mayhem).
     * Empty when the list is unavailable, which callers must read as "unknown", not "none".
     *
     * @param {string} gameMode
     * @returns {Promise<number[]>}
     */
    async spellsForMode(gameMode) {
      try {
        return [...(await list('summoner-spell'))]
          .filter(([, entry]) => entry.gameModes?.includes(gameMode))
          .map(([id]) => id)
      } catch {
        return []
      }
    },

    /** Forget loaded lists, e.g. after a client restart (possibly a new patch or language). */
    reset() {
      generation++
      lists.clear()
    },
  }
}

/** @typedef {ReturnType<typeof createGameDataService>} GameDataService */
