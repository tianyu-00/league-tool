import { EventEmitter } from 'node:events'
import {
  countCards,
  textWidth,
  cardCentres,
  nameSignature,
  signatureChanged,
  titleRegion,
} from '@shared/vision/geometry.js'
import { fitsWidth, matchAugment } from '../vision/match.js'
import { ocrLanguage } from '../vision/ocr.js'
import { ARENA_QUEUE_IDS, MAYHEM_QUEUE_IDS } from './champ-select-service.js'

/** @typedef {import('./client-state-service.js').ClientStateService} ClientStateService */
/** @typedef {import('./game-data-service.js').GameDataService} GameDataService */
/** @typedef {import('./settings-service.js').SettingsService} SettingsService */
/** @typedef {import('../lcu/client.js').LcuClient} LcuClient */
/** @typedef {import('../vision/capture.js').Frame} Frame */
/** @typedef {import('../vision/ocr.js').NameReader} NameReader */

/**
 * One of the cards on the augment choice. `augmentId` is null for a card that could not be told
 * from the client's augment list (it is shown as unknown, never guessed).
 *
 * @typedef {{
 *   augmentId: number | null,
 *   name: string | null,
 *   rarity: 'silver' | 'gold' | 'prismatic' | null,
 *   itemIds?: number[],
 * }} OfferedAugment
 *   `itemIds` is set for an Arena prismatic item (`augmentId` is then the first of them).
 *
 * @typedef {Object} AugmentState
 * @property {'off' | 'waiting' | 'preparing' | 'watching' | 'unavailable'} status
 *   off: the setting is off. waiting: on, but not in an ARAM: Mayhem or Arena game. preparing:
 *   loading the text recogniser (the first time it downloads its language data). watching: in one
 *   of those games. unavailable: on and in one, but it cannot work (see `reason`).
 * @property {'mayhem' | 'arena' | null} game  Which game is being watched (null while not).
 * @property {string | null} reason  A message for the player when `unavailable`.
 * @property {OfferedAugment[] | null} offer  The cards on screen now; null when no choice is showing.
 * @property {number} seq  Counts every new choice (and every reroll), so a consumer can tell a
 *   new offer from the same one.
 */

// The games it watches are ARAM: Mayhem and Arena (both use the same augment choice).
const IN_GAME_PHASES = new Set(['InProgress', 'Reconnect'])
const MIN_AUGMENT_ID = 1000
// Arena also offers prismatic items on the same kind of card. The client lists them as copies of
// the ordinary items with ids from 440000 (a name can have several: one per copy).
const PRISMATIC_ITEM_IDS = [440000, 450000]
// The offers seen are of three or four cards. One or two found means the others are still moving
// into place (the cards flip when rerolled), so that picture says nothing either way.
const MIN_CARDS = 3
// While the cards flip there is a picture or two without any. The offer is cleared only when this
// many pictures in a row show none, so a reroll does not make the overlay blink.
const CLEAR_AFTER_EMPTY = 2
// While nothing is on screen, a small picture checks for cards each second and a full one is taken
// only every this many seconds, as a net in case the small picture ever misses them.
const FULL_PICTURE_EVERY = 20
// A card that could not be told is read again (a name can be caught mid-animation), this many
// times in all, before it is left as unknown.
const UNKNOWN_READS = 3
// A card that comes out unknown is read again on the same picture, larger (normal size reads best
// - 22 of 22 sample cards, enlarging softens the text - but some characters only read larger), and
// on later pictures too, in case the first caught the name mid-animation.
const READ_SCALES = [1, 2]

/** @param {OfferedAugment[] | null} a @param {OfferedAugment[]} b */
const sameOffer = (a, b) =>
  a !== null && a.length === b.length && a.every((card, i) => card.augmentId === b[i].augmentId)

/**
 * Finds which augments the player is offered in an ARAM: Mayhem game by looking at the League
 * window, when the player turned it on. It only looks while a Mayhem game is running, one picture
 * after another (a window capture takes one to three seconds with many windows open), and only
 * reads the augment names; it sends nothing anywhere and never touches the game.
 *
 * @param {{
 *   lcu: Pick<LcuClient, 'get'>,
 *   clientState: Pick<ClientStateService, 'get' | 'onChange'>,
 *   gameData: Pick<GameDataService, 'augments' | 'augmentRarities' | 'names'>,
 *   settings: Pick<SettingsService, 'get' | 'onChange'>,
 *   capture: (options?: { probe?: boolean }) => Promise<Frame | null>,
 *   reader: Pick<NameReader, 'prepare' | 'read' | 'close'>,
 *   paused?: () => boolean,
 *   intervalMs?: number,
 *   fastIntervalMs?: number,
 *   measureName?: (bitmap: import('@shared/vision/geometry.js').Bitmap, region: import('@shared/vision/geometry.js').Region) => number,
 *   log?: (message: string) => void,
 *   debug?: (message: string, data?: unknown) => void,
 * }} deps
 */
export function createAugmentService({
  lcu,
  clientState,
  gameData,
  settings,
  capture,
  reader,
  paused = () => false,
  intervalMs = 1000,
  fastIntervalMs = 300,
  measureName = textWidth,
  log = (message) => console.warn(message),
  debug = () => {},
}) {
  const emitter = new EventEmitter()
  /** @type {AugmentState} */
  let state = { status: 'off', game: null, reason: null, offer: null, seq: 0 }
  /** @param {Partial<AugmentState>} patch */
  function set(patch) {
    const next = { ...state, ...patch }
    if (
      next.status === state.status &&
      next.game === state.game &&
      next.reason === state.reason &&
      next.seq === state.seq &&
      next.offer === state.offer
    ) {
      return
    }
    state = next
    debug('Augment overlay: state', {
      status: next.status,
      reason: next.reason,
      cards: next.offer?.map((card) => card.name ?? null) ?? null,
    })
    emitter.emit('change', state)
  }

  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null
  // Bumped whenever watching starts or stops, so a picture that finishes late is dropped.
  let run = 0
  let busy = false
  // The game window could not be captured in the last picture.
  let captureFailing = false
  /** @type {number[] | null} */
  let readSignature = null
  // How many more times to read cards that came out unknown, while they stay as they are.
  let readsLeft = 0
  // Pictures in a row without any card.
  let emptyPictures = 0
  /** @type {number | null} */
  let lastProbeCards = null
  let lastFullCards = -1
  // Small pictures in a row that showed no card, and no full picture taken since.
  let quietProbes = 0
  /** The game phase we last checked, and the answer. */
  let checkedGame = /** @type {boolean | null} */ (null)
  /** @type {{ id: number, name: string, itemIds?: number[] }[] | null} */
  let vocabulary = null
  /** @type {Record<number, 'silver' | 'gold' | 'prismatic'>} */
  let rarities = {}

  /** @returns {Promise<'mayhem' | 'arena' | null>} Which of the games it watches this is. */
  async function watchedGame() {
    try {
      const session = await lcu.get('/lol-gameflow/v1/session')
      const queue = session?.gameData?.queue?.id
      // Arena by its game mode too, so a queue id added later still counts.
      const mode = session?.gameData?.queue?.gameMode
      const game = MAYHEM_QUEUE_IDS.has(queue)
        ? 'mayhem'
        : ARENA_QUEUE_IDS.has(queue) || mode === 'CHERRY'
          ? 'arena'
          : null
      // Says why the overlay is (not) watching: the game's queue and what it was taken for.
      debug('Augment overlay: the game', {
        queueId: queue ?? null,
        gameMode: session?.gameData?.queue?.gameMode ?? null,
        watching: game,
      })
      return game
    } catch (error) {
      debug('Augment overlay: could not read the game', {
        error: /** @type {Error} */ (error)?.message ?? String(error),
      })
      return null
    }
  }

  /**
   * Loads what reading needs: the augment names in the client's language, their rarities and
   * the text recogniser for that language. Returns an explanation when it cannot.
   *
   * @param {'mayhem' | 'arena'} game  Mayhem's augments are the client's ids from 1000; Arena
   *   offers its own and many of Mayhem's (seen in real games), so it reads against every name.
   * @returns {Promise<string | null>}
   */
  async function prepare(game) {
    try {
      const [augments, rarityMap, itemNames, region] = await Promise.all([
        gameData.augments(),
        gameData.augmentRarities(),
        game === 'arena' ? gameData.names('item') : Promise.resolve({}),
        lcu.get('/riotclient/region-locale').catch(() => null),
      ])
      const names = /** @type {{ id: number, name: string, itemIds?: number[] }[]} */ (
        augments.filter((a) => a.name && (game === 'arena' || a.id >= MIN_AUGMENT_ID))
      )
      const items = new Map()
      for (const [key, name] of Object.entries(itemNames)) {
        const id = Number(key)
        if (!name || id < PRISMATIC_ITEM_IDS[0] || id >= PRISMATIC_ITEM_IDS[1]) continue
        const entry = items.get(name) ?? { id, name, itemIds: [] }
        entry.itemIds.push(id)
        items.set(name, entry)
      }
      names.push(...items.values())
      if (names.length === 0) return "The League client's augment list is not available."
      const locale = typeof region?.locale === 'string' ? region.locale : ''
      const language = ocrLanguage(locale)
      if (!language)
        return `Reading augments does not support the client language (${locale || 'unknown'}) yet.`
      await reader.prepare(
        language,
        names.map((a) => a.name),
      )
      vocabulary = names
      rarities = rarityMap
      debug('Augment overlay: ready', { game, names: names.length, language })
      return null
    } catch (error) {
      log(`Augment recognition could not start: ${/** @type {Error} */ (error)?.message ?? error}`)
      return 'The text recogniser could not start. It needs to download its language data once.'
    }
  }

  /**
   * @param {Frame} frame
   * @param {number} count
   * @param {number} scale
   * @param {number[] | null} [only]  Read just these cards (the others come back unknown).
   * @returns {Promise<OfferedAugment[]>}
   */
  async function readOffer(frame, count, scale, only = null) {
    const { width, height } = frame.bitmap
    const regions = cardCentres(width, height, count, state.game ?? 'mayhem').map((centre) =>
      titleRegion(width, height, centre, state.game ?? 'mayhem'),
    )
    const wanted = regions.map((_, i) => only === null || only.includes(i))
    const read = await reader.read(
      frame,
      regions.filter((_, i) => wanted[i]),
      scale,
    )
    let next = 0
    const texts = wanted.map((w) => (w ? (read[next++] ?? '') : ''))
    const result = texts.map((text, i) => {
      if (!wanted[i]) return { augmentId: null, name: null, rarity: null }
      const found = matchAugment(text, vocabulary ?? [])
      // A name whose width does not fit the text on the card is a misreading (the reader makes
      // up characters), whatever the match says.
      const hit =
        found && fitsWidth(found.name, measureName(frame.bitmap, regions[i])) ? found : null
      if (!hit) return { augmentId: null, name: null, rarity: null }
      if (hit.itemIds)
        return { augmentId: hit.id, name: hit.name, rarity: null, itemIds: hit.itemIds }
      return { augmentId: hit.id, name: hit.name, rarity: rarities[hit.id] ?? null }
    })
    // What the recogniser saw on the cards, to explain a card it could not tell (only the names of
    // the game's own augment cards, nothing else on the screen).
    debug('Augment overlay: read the cards', {
      picture: `${width}x${height}`,
      scale,
      read: texts,
      matched: result.map((card) => card.name),
    })
    return result
  }

  async function tick() {
    // While paused (the app's window is being dragged), no picture is taken: taking one holds up
    // the window, which stutters.
    if (!timer || busy || paused()) return
    busy = true
    const mine = run
    try {
      // Nothing shown and nothing left to read: a small picture first, and a full one only when
      // it shows cards (or now and then, as a net). Most of a game has no cards on screen.
      if (!state.offer && readsLeft === 0 && quietProbes < FULL_PICTURE_EVERY - 1) {
        const probe = await capture({ probe: true })
        if (mine !== run) return
        const seen = probe ? countCards(probe.bitmap, state.game ?? 'mayhem') : null
        if (seen !== lastProbeCards)
          debug('Augment overlay: small picture shows cards', { cards: seen })
        lastProbeCards = seen
        if (probe && seen === 0) {
          quietProbes++
          emptyPictures++
          if (emptyPictures >= CLEAR_AFTER_EMPTY) readSignature = null
          return
        }
      }
      quietProbes = 0
      const frame = await capture()
      if (mine !== run) return
      if (!frame) {
        captureFailing = true
        set({ status: 'unavailable', reason: 'The screen cannot be captured.' })
        return
      }
      if (captureFailing) {
        captureFailing = false
        set({ status: 'watching', reason: null })
      }
      const count = countCards(frame.bitmap, state.game ?? 'mayhem')
      if (count !== lastFullCards)
        debug('Augment overlay: full picture shows cards', { cards: count })
      lastFullCards = count
      // Cards that are still sliding in are not counted (their positions are not all in place
      // yet), and a read that caught the names mid-animation is corrected by the next picture,
      // because the fingerprint changes. So the first full picture is read straight away.
      if (count === 0) {
        emptyPictures++
        if (emptyPictures >= CLEAR_AFTER_EMPTY) {
          readSignature = null
          readsLeft = 0
          if (state.offer) set({ offer: null })
        }
        return
      }
      emptyPictures = 0
      if (count < MIN_CARDS) return
      const signature = nameSignature(frame.bitmap, count, state.game ?? 'mayhem')
      // The same cards as already read: nothing to do, unless one could not be told yet. New
      // cards (or a reroll): read them.
      const changed = !readSignature || signatureChanged(readSignature, signature)
      if (!changed && readsLeft === 0) return
      if (changed) readsLeft = UNKNOWN_READS
      // The same cards read again: only the ones not told yet are read, and a card that was told
      // stays, whatever this reading made of it.
      const before = state.offer
      const unknownBefore =
        !changed && before?.length === count
          ? before.flatMap((card, i) => (card.augmentId === null ? [i] : []))
          : null
      let read = await readOffer(frame, count, READ_SCALES[0], unknownBefore)
      // A card that did not read is tried at once on the same picture, larger, instead of waiting
      // for the next picture (the text reader is better at some characters at another size).
      for (const scale of READ_SCALES.slice(1)) {
        if (mine !== run) return
        const missing = read.flatMap((card, i) =>
          card.augmentId === null && (unknownBefore === null || unknownBefore.includes(i))
            ? [i]
            : [],
        )
        if (missing.length === 0) break
        const again = await readOffer(frame, count, scale, missing)
        read = read.map((card, i) => (missing.includes(i) ? again[i] : card))
      }
      if (mine !== run) return
      const offer =
        !changed && before?.length === read.length
          ? read.map((card, i) => (before[i].augmentId !== null ? before[i] : card))
          : read
      readSignature = signature
      readsLeft = offer.some((card) => card.augmentId === null) ? Math.max(0, readsLeft - 1) : 0
      // Not one card is an augment: it is not an augment choice. Something else on screen has
      // the same shape (the scoreboard that Tab opens did), so show nothing.
      if (offer.every((card) => card.augmentId === null)) {
        if (state.offer) set({ offer: null })
        return
      }
      if (!sameOffer(state.offer, offer)) set({ offer, seq: state.seq + 1 })
    } catch (error) {
      log(`Augment recognition failed: ${/** @type {Error} */ (error)?.message ?? error}`)
    } finally {
      busy = false
    }
  }

  // Looks again soon while cards are on screen, so a reroll shows and a pick clears quickly; at a
  // relaxed pace otherwise.
  function schedule() {
    const cardsShown = state.offer !== null || lastFullCards > 0
    timer = setTimeout(
      async () => {
        await tick()
        if (timer) schedule()
      },
      cardsShown ? fastIntervalMs : intervalMs,
    )
    timer.unref?.()
  }

  function stopWatching() {
    run++
    if (timer) clearTimeout(timer)
    timer = null
    readSignature = null
    readsLeft = 0
    emptyPictures = 0
    quietProbes = 0
    lastFullCards = -1
    captureFailing = false
    reader.close().catch(() => {})
  }

  /** Decides whether to be watching, from the setting and the game. */
  async function evaluate() {
    const on = settings.get().augmentRecognition
    const phase = clientState.get().phase
    const inGame = on && phase !== null && IN_GAME_PHASES.has(phase)
    if (!on) {
      checkedGame = null
      stopWatching()
      return set({ status: 'off', game: null, reason: null, offer: null })
    }
    if (!inGame) {
      checkedGame = null
      stopWatching()
      return set({ status: 'waiting', game: null, reason: null, offer: null })
    }
    if (timer || checkedGame !== null) return // already decided for this game
    checkedGame = false
    const mine = ++run
    const game = await watchedGame()
    if (mine !== run) return
    if (!game) return set({ status: 'waiting', game: null, reason: null, offer: null })
    checkedGame = true
    set({ status: 'preparing', game, reason: null, offer: null })
    const problem = await prepare(game)
    if (mine !== run) return
    if (problem) return set({ status: 'unavailable', game, reason: problem, offer: null })
    set({ status: 'watching', game, reason: null })
    schedule()
  }

  clientState.onChange(() => void evaluate())
  settings.onChange(() => void evaluate())
  void evaluate()

  return {
    /** @returns {AugmentState} */
    get: () => state,
    /**
     * @param {(state: AugmentState) => void} listener
     * @returns {() => void} unsubscribe
     */
    onChange(listener) {
      emitter.on('change', listener)
      return () => emitter.off('change', listener)
    },
    /** Take one picture now (the timer does this every second, faster while cards are shown); for tests. */
    tick,
    stop: stopWatching,
  }
}

/** @typedef {ReturnType<typeof createAugmentService>} AugmentService */
