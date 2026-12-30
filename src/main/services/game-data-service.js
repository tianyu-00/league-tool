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
 *   text?: string,
 *   antiHeal?: boolean,
 *   tags?: string[],
 * }} GameDataEntry
 *   rarity: augments only; null for others such as event augments.
 *   price, final, text: items only: the full price, whether it is a finished item that can be
 *   bought (no component of anything, not a champion's own or an enchantment), and what it does
 *   as plain text. antiHeal: it applies Grievous Wounds (reduces healing); tags: what it
 *   builds into, from the client's categories (`armor pen`, `lifesteal`, …).
 *   nameId: augments only, the internal name (`ARAM_Quest_SteelYourHeart`).
 *   alias: champions only, Riot's champion key (`TahmKench`).
 *   gameModes: summoner spells only, the modes the spell can be picked in (`KIWI` is Mayhem).
 */

const ASSET_PREFIX = '/lol-game-data/assets/'

const MAX_ITEM_TEXT = 320

/**
 * Items that apply Grievous Wounds in every patch so far (Bramble Vest, Executioner's Calling,
 * Oblivion Orb). The client names that effect in the player's language, so the name is learned from
 * what these three share, and every item carrying the same keyword counts.
 */
const GRIEVOUS_ANCHORS = [3076, 3123, 3916]

/**
 * An item's description as plain text: the client marks it up with tags (`<stats>`, `<passive>`,
 * `<br>`); paragraphs become " | ". Kept short for the AI prompt.
 *
 * @param {unknown} description
 * @returns {string}
 */
export function plainText(description) {
  if (typeof description !== 'string') return ''
  const text = description
    .replace(/(?:<br\s*\/?>\s*){2,}/gi, ' | ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .replace(/(?:\s*\|\s*)+/g, ' | ')
    .replace(/^ \| | \| $/g, '')
    .trim()
  return text.length > MAX_ITEM_TEXT ? `${text.slice(0, MAX_ITEM_TEXT - 1)}…` : text
}

/**
 * How a champion plays, from the client's own data. The ratings run 0 to 3.
 *
 * @typedef {Object} ChampionProfile
 * @property {string} alias  Riot's English champion key (`Soraka`), for models that know it better.
 * @property {string[]} roles
 * @property {string} attackType  `melee` or `ranged`.
 * @property {string} damageType  `physical`, `magic` or `mixed`.
 * @property {number} damage
 * @property {number} durability
 * @property {number} crowdControl
 * @property {number} mobility
 * @property {number} utility
 */

/**
 * @typedef {Object} ItemFlags
 * @property {boolean} antiHeal  Reduces healing (Grievous Wounds).
 * @property {boolean} heals  Gives lifesteal or omnivamp.
 * @property {boolean} armor
 * @property {boolean} magicResist
 */

const DAMAGE_TYPES = /** @type {Record<string, string>} */ ({
  kPhysical: 'physical',
  kMagic: 'magic',
  kMixed: 'mixed',
})

/**
 * @param {any} json  A champion's file (`champions/<id>.json`).
 * @returns {ChampionProfile | null}
 */
export function parseChampionProfile(json) {
  if (!json || typeof json !== 'object') return null
  const rating = (/** @type {unknown} */ n) => (Number.isFinite(Number(n)) ? Number(n) : 0)
  const play = json.playstyleInfo ?? {}
  return {
    alias: '',
    roles: Array.isArray(json.roles) ? json.roles.filter((r) => typeof r === 'string') : [],
    attackType: json.tacticalInfo?.attackType === 'ranged' ? 'ranged' : 'melee',
    damageType: DAMAGE_TYPES[json.tacticalInfo?.damageType] ?? 'mixed',
    damage: rating(play.damage),
    durability: rating(play.durability),
    crowdControl: rating(play.crowdControl),
    mobility: rating(play.mobility),
    utility: rating(play.utility),
  }
}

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
  /** @type {Map<number, Set<string>>} */
  const keywords = new Map()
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
        text: plainText(raw.description),
        tags: itemTags(raw.categories),
        final:
          raw.inStore === true &&
          Array.isArray(raw.to) &&
          raw.to.length === 0 &&
          price >= 900 &&
          id < 100000 &&
          !raw.requiredChampion &&
          raw.isEnchantment !== true,
        to: Array.isArray(raw.to) ? raw.to.filter((n) => typeof n === 'number') : [],
        part: isPart(raw, price, id),
      })
      keywords.set(id, itemKeywords(raw.description))
    } else {
      map.set(id, { name, iconPath })
    }
  }
  if (kind === 'item') markAntiHeal(map, keywords)
  return map
}

/**
 * A starter or a component that is worth buying on its way to a finished item: a piece that builds
 * into something (300 to 1600 gold), or a lane starter such as Doran's.
 *
 * @param {any} raw
 * @param {number} price
 * @param {number} id
 */
function isPart(raw, price, id) {
  if (raw.inStore !== true || raw.requiredChampion || raw.isEnchantment === true || id >= 100000) {
    return false
  }
  const categories = Array.isArray(raw.categories) ? raw.categories : []
  if (categories.includes('Consumable') || categories.includes('Trinket')) return false
  const builds = Array.isArray(raw.to) && raw.to.length > 0
  const starter = categories.includes('Lane') && price >= 400 && price <= 500
  return (builds && price >= 300 && price <= 1600) || starter
}

const TAGS = /** @type {Record<string, string>} */ ({
  Armor: 'armor',
  SpellBlock: 'magic resist',
  MagicResist: 'magic resist',
  ArmorPenetration: 'armor pen',
  MagicPenetration: 'magic pen',
  Tenacity: 'tenacity',
  LifeSteal: 'lifesteal',
  SpellVamp: 'omnivamp',
  Damage: 'AD',
  SpellDamage: 'AP',
  CriticalStrike: 'crit',
  AttackSpeed: 'attack speed',
  OnHit: 'on-hit',
  Health: 'health',
  Mana: 'mana',
  AbilityHaste: 'ability haste',
})

/**
 * What an item gives, from the client's own categories (they do not depend on the language).
 *
 * @param {unknown} categories
 * @returns {string[]}
 */
function itemTags(categories) {
  if (!Array.isArray(categories)) return []
  return [...new Set(categories.map((c) => TAGS[c]).filter(Boolean))]
}

/** @param {unknown} description */
function itemKeywords(description) {
  const found =
    typeof description === 'string' ? description.matchAll(/<keyword>([^<]+)<\/keyword>/g) : []
  // "40%重伤" and "重伤" are the same effect: drop a leading number.
  return new Set([...found].map((m) => m[1].replace(/^[\d.,%\s]+/, '').trim()))
}

/**
 * Flags the items that carry the Grievous Wounds keyword.
 *
 * @param {Map<number, GameDataEntry>} map
 * @param {Map<number, Set<string>>} keywords
 */
function markAntiHeal(map, keywords) {
  const anchors = GRIEVOUS_ANCHORS.map((id) => keywords.get(id)).filter((set) => set !== undefined)
  if (anchors.length === 0) return
  const shared = [...anchors[0]].filter((word) => anchors.every((set) => set.has(word)))
  if (shared.length !== 1) return
  for (const [id, entry] of map) {
    if (keywords.get(id)?.has(shared[0])) entry.antiHeal = true
  }
}

/**
 * @param {{ lcu: Pick<LcuClient, 'get'> }} deps
 */
export function createGameDataService({ lcu }) {
  /** @type {Map<GameDataKind, Promise<Map<number, GameDataEntry>>>} */
  const lists = new Map()
  let generation = 0
  /** @type {Map<number, Promise<ChampionProfile | null>>} */
  const profiles = new Map()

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
     * The finished items that can be bought, with their price (and the starters and components that build into them), in the client's language. Empty when
     * the list is unavailable.
     *
     * @returns {Promise<{ id: number, name: string, price: number, text: string, antiHeal: boolean, tags: string[], part?: boolean, to?: number[] }[]>}
     */
    async itemCatalog() {
      try {
        const all = await list('item')
        return [...all]
          .filter(([, entry]) => (entry.final || entry.part) && entry.name)
          .map(([id, entry]) => ({
            id,
            name: entry.name,
            price: entry.price ?? 0,
            text: entry.text ?? '',
            antiHeal: entry.antiHeal === true,
            tags: entry.tags ?? [],
            // A starter or component, with the finished items it builds into.
            ...(entry.final
              ? {}
              : { part: true, to: (entry.to ?? []).filter((t) => all.get(t)?.final) }),
          }))
      } catch {
        return []
      }
    },

    /**
     * What each of these items does, as plain text (any item, finished or not). Items without a
     * description are left out. Empty when the list is unavailable.
     *
     * @param {number[]} ids
     * @returns {Promise<Record<number, string>>}
     */
    async itemTexts(ids) {
      try {
        const map = await list('item')
        /** @type {Record<number, string>} */
        const out = {}
        for (const id of ids) {
          const text = map.get(id)?.text
          if (text) out[id] = text
        }
        return out
      } catch {
        return {}
      }
    },

    /**
     * Which of these items reduce healing (Grievous Wounds), give lifesteal or omnivamp, armor or
     * magic resist.
     * Empty when the list is unavailable.
     *
     * @param {number[]} ids
     * @returns {Promise<Record<number, ItemFlags>>}
     */
    async itemFlags(ids) {
      try {
        const map = await list('item')
        /** @type {Record<number, ItemFlags>} */
        const out = {}
        for (const id of ids) {
          const entry = map.get(id)
          if (!entry) continue
          const tags = entry.tags ?? []
          out[id] = {
            antiHeal: entry.antiHeal === true,
            heals: tags.includes('lifesteal') || tags.includes('omnivamp'),
            armor: tags.includes('armor'),
            magicResist: tags.includes('magic resist'),
          }
        }
        return out
      } catch {
        return {}
      }
    },

    /**
     * The client's language as a locale (`zh_CN`, `en_GB`), `en_US` when it cannot be read.
     *
     * @returns {Promise<string>}
     */
    async locale() {
      try {
        const locale = (await lcu.get('/riotclient/region-locale'))?.locale
        return typeof locale === 'string' && /^[a-z]{2}_[A-Z]{2}$/.test(locale) ? locale : 'en_US'
      } catch {
        return 'en_US'
      }
    },

    /**
     * A champion's id from its name in the client's language, or null.
     *
     * @param {string} name
     * @returns {Promise<number | null>}
     */
    async championId(name) {
      try {
        for (const [id, entry] of await list('champion')) if (entry.name === name) return id
      } catch {
        // the list is unavailable
      }
      return null
    },

    /**
     * How each champion plays (damage type, roles, ratings), by champion name in the client's
     * language. Champions that cannot be found or read are left out. Each is fetched once.
     *
     * @param {string[]} championNames
     * @returns {Promise<Record<string, ChampionProfile>>}
     */
    async championProfiles(championNames) {
      /** @type {Record<string, ChampionProfile>} */
      const out = {}
      try {
        const map = await list('champion')
        const idByName = new Map([...map].map(([id, entry]) => [entry.name, id]))
        await Promise.all(
          [...new Set(championNames)].map(async (name) => {
            const id = idByName.get(name)
            if (id === undefined) return
            let pending = profiles.get(id)
            if (!pending) {
              const started = generation
              pending = lcu.get(`${ASSET_PREFIX}v1/champions/${id}.json`).then(
                (json) => parseChampionProfile(json),
                () => {
                  if (started === generation) profiles.delete(id)
                  return null
                },
              )
              profiles.set(id, pending)
            }
            const profile = await pending
            if (profile) out[name] = { ...profile, alias: map.get(id)?.alias ?? '' }
          }),
        )
      } catch {
        // the champion list is unavailable: no profiles
      }
      return out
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
      profiles.clear()
    },
  }
}

/** @typedef {ReturnType<typeof createGameDataService>} GameDataService */
