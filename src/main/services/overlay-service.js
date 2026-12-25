import { EventEmitter } from 'node:events'
import { bestTag, sortCombos } from '@shared/combos.js'

/** @typedef {import('./augment-service.js').AugmentService} AugmentService */
/** @typedef {import('./augment-service.js').OfferedAugment} OfferedAugment */
/** @typedef {import('./champ-select-service.js').ChampSelectService} ChampSelectService */
/** @typedef {import('./game-data-service.js').GameDataService} GameDataService */
/** @typedef {import('./mayhem-service.js').MayhemService} MayhemService */

/**
 * What the in-game overlay shows while an augment choice is on screen.
 *
 * @typedef {Object} OverlayCard  A box above one offered card.
 * @property {number | null} augmentId  Null for a card that could not be read.
 * @property {string | null} name
 * @property {number | null} tier  The tier for this champion, 0 (best) to 5; null without data (and
 *   in Arena, whose augments have a pick rate only).
 * @property {string | null} tierLabel  The source's own tier text (arammayhem.com's `A+`), shown
 *   instead of the number; null for OP.GG's.
 * @property {number | null} pickRate  0–1.
 * @property {boolean} [overall]  The pick rate is the augment's over all champions (the source
 *   has none for this champion).
 * @property {number | null} score  OP.GG's performance score, 0–100; null when the source has none.
 * @property {boolean} [item]  An Arena prismatic item (its pick rate is among the champion's items).
 * @property {number | null} [winRate]  Items only: 0–1.
 * @property {number | null} [avgPlace]  Items only: the average placement (1–8).
 * @property {boolean} inCombo  Belongs to one of the champion's combos (the box glows).
 *
 * @typedef {Object} OverlayCombo
 * @property {string | null} tag  The combo's best tag (`god`, `strong`, `trap` …).
 * @property {string | null} note  The site's comment on the combo, when it has one.
 * @property {{ id: number, name: string, offered: boolean }[]} parts  Its augments; the ones on
 *   offer now are marked.
 *
 * @typedef {{ visible: false } | {
 *   visible: true,
 *   championName: string,
 *   source?: 'opgg' | 'arammayhem',
 *   game?: 'mayhem' | 'arena',
 *   cards: OverlayCard[],
 *   combos: OverlayCombo[],
 *   hiddenCombos: number,
 *   hiddenTrap: boolean,
 * }} OverlayState
 */

/** The combo panel holds this many rows; the rest are counted. */
export const MAX_COMBO_ROWS = 6
const WARNING_TAGS = new Set(['trap', 'bug'])

/**
 * The overlay's contents from what was read and what is known about the champion. Only combos
 * that include at least one offered augment are listed, best first.
 *
 * @param {{
 *   offer: OfferedAugment[],
 *   championName: string,
 *   source?: 'opgg' | 'arammayhem',
 *   game?: 'mayhem' | 'arena',
 *   stats: { id: number, tier: number | null, score: number | null, pickRate: number, label?: string }[] | null,
 *   overall?: { id: number, pickRate: number, tier?: number, label?: string }[] | null,
 *   combos: { augmentIds: number[], tags: string[], source?: string, note?: string | null }[] | null,
 *   names: Record<number, string>,
 * }} input
 * @returns {OverlayState}
 */
export function buildOverlay({ offer, championName, source, game, stats, overall, combos, names }) {
  const offered = new Set(
    offer.flatMap((card) => (card.augmentId === null ? [] : [card.augmentId])),
  )
  const relevant = sortCombos(
    // Players' combos are for the Champion info page; the overlay stays with the curated ones.
    (combos ?? []).filter(
      (combo) => combo.source !== 'community' && combo.augmentIds.some((id) => offered.has(id)),
    ),
  )
  const shown = relevant.slice(0, MAX_COMBO_ROWS)
  const hidden = relevant.slice(MAX_COMBO_ROWS)
  const statOf = new Map((stats ?? []).map((s) => [s.id, s]))
  const overallOf = new Map((overall ?? []).map((s) => [s.id, s]))
  return {
    visible: true,
    championName,
    source,
    game,
    cards: offer.map((card) => {
      const stat = card.augmentId === null ? undefined : statOf.get(card.augmentId)
      const fallback = card.augmentId === null || stat ? undefined : overallOf.get(card.augmentId)
      if (fallback !== undefined) {
        return {
          augmentId: card.augmentId,
          name: card.name,
          tier: fallback.tier ?? null,
          tierLabel: fallback.label ?? null,
          pickRate: fallback.pickRate,
          score: null,
          overall: true,
          inCombo: relevant.some((c) => c.augmentIds.includes(card.augmentId)),
        }
      }
      return {
        augmentId: card.augmentId,
        name: card.name,
        tier: stat?.tier ?? null,
        tierLabel: stat?.label ?? null,
        pickRate: stat?.pickRate ?? null,
        score: stat && !stat.label ? (stat.score ?? null) : null,
        inCombo:
          card.augmentId !== null && relevant.some((c) => c.augmentIds.includes(card.augmentId)),
      }
    }),
    combos: shown.map((combo) => ({
      tag: bestTag(combo.tags),
      note: combo.note?.trim() || null,
      parts: combo.augmentIds.map((id) => ({
        id,
        name: names[id] ?? String(id),
        offered: offered.has(id),
      })),
    })),
    hiddenCombos: hidden.length,
    hiddenTrap: hidden.some((combo) => combo.tags.some((tag) => WARNING_TAGS.has(tag))),
  }
}

/**
 * Keeps the overlay's contents current: while the augment choice is on screen (and the overlay is
 * on), the offered augments with their stats for the player's champion and the combos they are
 * part of. The player's champion is the one from champion select; without one there is nothing
 * to show, unless the app started after champion select (a restart mid-game): then the game's
 * own list of who plays whom tells.
 *
 * @param {{
 *   augments: Pick<AugmentService, 'get' | 'onChange'>,
 *   champSelect: Pick<ChampSelectService, 'get' | 'onChange'>,
 *   mayhem: Pick<MayhemService, 'getMayhemChampion' | 'getArenaChampion'>,
 *   gameData: Pick<GameDataService, 'names'>,
 *   findOwnChampion?: () => Promise<number | null>,
 *   debug?: (message: string, data?: unknown) => void,
 *   log?: (message: string) => void,
 * }} deps
 */
export function createOverlayService({
  augments,
  champSelect,
  mayhem,
  gameData,
  findOwnChampion = async () => null,
  debug = () => {},
  log = (message) => console.warn(message),
}) {
  const emitter = new EventEmitter()
  /** @type {OverlayState} */
  let state = { visible: false }
  /** @param {OverlayState} next */
  function set(next) {
    if (!next.visible && !state.visible) return
    state = next
    emitter.emit('change', state)
  }

  // The player's champion: kept after the champion select ends, because the game follows it.
  /** @type {number | null} */
  const watched = (/** @type {{ mayhem: boolean, arena: boolean }} */ s) => s.mayhem || s.arena
  let championId = watched(champSelect.get()) ? champSelect.get().championId : null
  let version = 0

  async function update() {
    const mine = ++version
    const { status, offer, game } = augments.get()
    if (status !== 'watching' || !offer) return set({ visible: false })
    if (championId === null) {
      championId = await findOwnChampion()
      if (mine !== version) return
      debug('Augment overlay: the champion from the game', { championId })
    }
    if (championId === null) return set({ visible: false })
    const id = championId
    try {
      if (game === 'arena') {
        const [data, augmentNames, championNames] = await Promise.all([
          mayhem.getArenaChampion(id),
          gameData.names('augment'),
          gameData.names('champion'),
        ])
        if (mine !== version) return
        // Prismatic items come with their pick rate among the champion's prismatic items.
        const itemOptions = new Map(data.ok ? data.build.lastItems.map((o) => [o.ids[0], o]) : [])
        const itemRates = new Map([...itemOptions].map(([itemId, o]) => [itemId, o.pickRate]))
        const cards = offer.map((card) => {
          if (!card.itemIds) return card
          const own = card.itemIds.find((itemId) => itemRates.has(itemId))
          return { ...card, augmentId: own ?? card.augmentId }
        })
        const state = buildOverlay({
          offer: cards,
          championName: championNames[id] ?? '',
          source: 'opgg',
          game: 'arena',
          // OP.GG gives Arena augments a pick rate only: no tier, no score.
          stats: data.ok
            ? [
                ...data.augments.map((a) => ({
                  id: a.id,
                  tier: null,
                  score: null,
                  pickRate: a.pickRate,
                })),
                ...[...itemRates].map(([itemId, pickRate]) => ({
                  id: itemId,
                  tier: null,
                  score: null,
                  pickRate,
                })),
              ]
            : null,
          combos: null,
          names: augmentNames,
        })
        if (state.visible)
          state.cards = state.cards.map((c, i) => {
            if (!offer[i].itemIds) return c
            const option = itemOptions.get(c.augmentId ?? 0)
            return {
              ...c,
              item: true,
              winRate: option?.winRate ?? null,
              avgPlace: option?.avgPlace ?? null,
            }
          })
        return set(state)
      }
      const [data, augmentNames, championNames] = await Promise.all([
        mayhem.getMayhemChampion(id),
        gameData.names('augment'),
        gameData.names('champion'),
      ])
      if (mine !== version) return
      set(
        buildOverlay({
          offer,
          championName: championNames[id] ?? '',
          source: data.ok ? data.source : undefined,
          game: 'mayhem',
          stats: data.ok ? data.augments : null,
          overall: data.ok ? data.overall : null,
          combos: data.ok ? data.combos : null,
          names: augmentNames,
        }),
      )
    } catch (error) {
      log(`Could not prepare the overlay: ${/** @type {Error} */ (error)?.message ?? error}`)
    }
  }

  /** Loads a champion's data ahead of the first offer (it is cached, so the offer is instant). */
  function warm(/** @type {number} */ id) {
    // The champion select's mode tells which data the game will want; it is cached.
    const kind = champSelect.get().arena ? 'arena' : 'mayhem'
    if (kind === 'arena') mayhem.getArenaChampion(id).catch(() => {})
    else mayhem.getMayhemChampion(id).catch(() => {})
    gameData.names('augment').catch(() => {})
  }
  if (championId !== null) warm(championId)

  champSelect.onChange((next) => {
    if (!next.active || !watched(next) || next.championId === null) return
    if (next.championId !== championId) warm(next.championId)
    championId = next.championId
  })
  augments.onChange(() => void update())

  return {
    /** @returns {OverlayState} */
    get: () => state,
    /**
     * @param {(state: OverlayState) => void} listener
     * @returns {() => void} unsubscribe
     */
    onChange(listener) {
      emitter.on('change', listener)
      return () => emitter.off('change', listener)
    },
  }
}

/** @typedef {ReturnType<typeof createOverlayService>} OverlayService */
