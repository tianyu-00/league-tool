import { EventEmitter } from 'node:events'
import { z } from 'zod'
import { opggPosition } from '@shared/modes.js'
import { itemSignature, parseSnapshot } from '../live/snapshot.js'

/** @typedef {import('./client-state-service.js').ClientStateService} ClientStateService */
/** @typedef {import('./game-data-service.js').GameDataService} GameDataService */
/** @typedef {import('./settings-service.js').SettingsService} SettingsService */
/** @typedef {import('../live/client.js').LiveClient} LiveClient */
/** @typedef {import('../ai/gemini.js').GeminiClient} GeminiClient */
/** @typedef {import('../live/snapshot.js').LiveSnapshot} LiveSnapshot */

/**
 * What the overlay shows. `visible` is false when there is nothing to show or the player hid it.
 *
 * @typedef {Object} AdviceState
 * @property {boolean} active  A game is on and the advice is working (the key is watched).
 * @property {boolean} visible  There is advice and the player is holding the show key.
 * @property {boolean} held  The show key (Tab by default) is down.
 * @property {string} summary  What the model saw as the main threat, a few words.
 * @property {string} note  The model's read of the situation, a sentence or two, shown under the items.
 * @property {number} gold
 * @property {{ title: string, gold: string }} labels  The panel's own words, in the client's language.
 * @property {{ id: number, name: string, reason: string, price: number }[]} items
 * @property {string | null} error  Why there is no (new) advice, for the player.
 */

/** The build data for a game mode (Mayhem's comes from arammayhem.com, see `championBuild`). */
const BUILD_MODES = /** @type {Record<string, string>} */ ({
  KIWI: 'mayhem',
  ARAM: 'aram',
  CLASSIC: 'rift',
  URF: 'urf',
})

/** The map each mode is played on (Data Dragon's map ids): Howling Abyss and Summoner's Rift. */
const MAP_IDS = /** @type {Record<string, number>} */ ({ KIWI: 12, ARAM: 12, CLASSIC: 11, URF: 11 })

/** How many times to wait for the player's champion profile before asking without it. */
const PROFILE_TRIES = 5

/**
 * Keeps what can be bought in this mode. `maps` is Data Dragon's list of the maps each item is sold
 * on (null when unavailable: nothing is removed; an item it does not know is kept). A component
 * whose finished items are all gone is dropped too.
 *
 * @template {{ id: number, part?: boolean, to?: number[] }} T
 * @param {T[]} catalog
 * @param {Map<number, Set<number>> | null} maps
 * @param {string} mode
 * @returns {T[]}
 */
export function catalogFor(catalog, maps, mode) {
  const map = MAP_IDS[mode]
  if (!maps || map === undefined) return catalog
  const sold = (/** @type {number} */ id) => maps.get(id)?.has(map) ?? true
  const available = new Set(catalog.filter((item) => sold(item.id)).map((item) => item.id))
  return catalog
    .filter((item) => available.has(item.id))
    .map((item) => ({ item, to: item.to?.filter((t) => available.has(t)) }))
    .filter(({ item, to }) => !(item.part && item.to?.length && to?.length === 0))
    .map(({ item, to }) => (item.part && to ? { ...item, to } : item))
}

const IN_GAME_PHASES = new Set(['InProgress', 'Reconnect'])
const MAX_ITEMS = 3

/** The panel's own words by language (the model writes the rest in the client's language). */
const LABELS = {
  en: { title: 'Consider next', gold: 'gold' },
  zh: { title: '下一步考虑', gold: '金币' },
  zhTW: { title: '下一步考慮', gold: '金幣' },
  ja: { title: '次に検討', gold: 'ゴールド' },
  ko: { title: '다음 추천', gold: '골드' },
}

/** @param {string} locale  `zh_CN`, `en_GB` ... */
const labelsFor = (locale) =>
  locale === 'zh_TW' ? LABELS.zhTW : (LABELS[/** @type {'en'} */ (locale.slice(0, 2))] ?? LABELS.en)

/** @param {string} locale  `zh_CN` -> `Chinese (China)`, for telling the model what to write in. */
const languageName = (locale) =>
  new Intl.DisplayNames(['en'], { type: 'language' }).of(locale.replace('_', '-')) ?? 'English'

/** @param {string} language  What the player's client is written in (`Chinese (China)`). */
const systemFor = (language) =>
  [
    'You help a League of Legends player decide which items to consider buying next.',
    "You get the game mode, the time, the player's gold, items and stats, their team and the enemy team (each champion with a short profile: roles, melee or ranged, main damage type, and ratings from 0 to 3) with the items everyone owns, what the items on the board do, and a catalog of buyable finished items with what each one does in this patch.",
    `Suggest ${MAX_ITEMS} items from the catalog (2 only if fewer than ${MAX_ITEMS} make sense), by id, best first. Never suggest an item the player already owns or an id that is not in the catalog. Go by what the catalog says each item does, not by what you remember of it.`,
    'The catalog may also have a "Components and starters" section (each with the finished items it builds into). It is there only while the player has no finished item yet, for their first purchase: then fill "starters" with one or two starters or components from that section that the player can afford now and that fit their champion, naming the finished item each builds toward in the reason, and put finished items to work toward in "items", even ones they cannot afford yet. Without that section leave "starters" empty and suggest finished items freely, whether or not the player can afford them yet.',
    "Think about what the enemy team deals (physical, magic, true damage), healing and shields, crowd control, who is ahead, what the player's champion needs, and what the player can afford now or soon.",
    'You may also get your previous suggestions and what changed since. Judge the game again from scratch: keep a previous pick only if it is still among the best now, and replace any that the changes make less useful (items the enemies or the player bought, kills, gold). The list should follow the game, so do not repeat it out of habit.',
    'Everything is for the player\'s own champion (the "Me" line). Judge how well each item fits that champion: its role (marksman, mage, assassin, fighter, tank, enchanter or other support), its damage type, what it scales with and how it plays. Any champion can build an off-role item when the game calls for it, and some roles overlap (a support can be an enchanter or a tank), so this is a ranking, not a ban: put the items that fit the champion best first, and suggest an off-role item only when the situation makes it clearly better than the items that fit.',
    'First set "healing" for the enemy team: "heavy" when two or more enemies heal or shield a lot (healers and enchanters, champions with strong self-heal, lifesteal or omnivamp items), "some" when one does, "none" otherwise. Think of the champions\' kits, not only their items. When healing is "some" or "heavy" and nobody on the player\'s team has an item that reduces healing yet, set "antiHealItemId" to the id of the item marked [reduces healing] that fits the player\'s champion best, and put it among the picks; otherwise set it to 0 (none fits the champion at all, or healing is "none", or the player\'s team already has one).',
    'Answer the situation, not just the champion. First write "analysis": the player reads it in the game under the items, so make it at most two short sentences (under 170 characters; for Chinese, Japanese or Korean under 70) in plain {LANG} that say what the enemy team and the game call for and why you picked these items. Base it on the two or three things about the enemy team and this game that should decide the picks, for example heavy healing or shields, many tanks or high armor, mostly magic damage, lots of crowd control, burst that kills the player fast, or who is ahead. Then choose items that counter those things. For example: a lot of enemy healing and no item that reduces it on the player\'s team yet calls for an item marked [reduces healing]; several tanks or stacked armor calls for armor or magic penetration or percent-health damage; mostly one damage type calls for resistance to it; heavy crowd control calls for tenacity or a cleanse; a fast burst threat calls for a defensive or stasis item. These are examples of reasoning, not a checklist: weigh them against what the player\'s champion can use, the gold, and the time; how well the item fits the champion decides the order.',
    "You may get the popular builds for the player's champion (from OP.GG: what players of that champion usually buy, with how often and how often they win). Use them to judge what fits the champion, but the situation can call for something else.",
    'The catalog tags each item with what it gives (AD, AP, crit, attack speed, on-hit, health, mana, ability haste, armor, magic resist, armor pen, magic pen, tenacity, lifesteal, omnivamp, reduces healing).',
    'Give each item a reason of at most 8 words (for Chinese, Japanese or Korean at most 16 characters), in {LANG}. These are options for the player to weigh, not orders.',
    'Also give "summary": at most 24 characters naming the main threat, such as "3 AD, 1 healer".',
    'Write "analysis", "summary" and every reason in {LANG}, the language of the player\'s game client; item and champion names are given in it already.',
  ]
    .join(' ')
    .replaceAll('{LANG}', language)

const SCHEMA = {
  type: 'OBJECT',
  propertyOrdering: ['healing', 'antiHealItemId', 'analysis', 'summary', 'starters', 'items'],
  properties: {
    healing: { type: 'STRING', format: 'enum', enum: ['none', 'some', 'heavy'] },
    antiHealItemId: { type: 'INTEGER' },
    analysis: { type: 'STRING' },
    summary: { type: 'STRING' },
    starters: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { id: { type: 'INTEGER' }, reason: { type: 'STRING' } },
        required: ['id', 'reason'],
      },
    },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { id: { type: 'INTEGER' }, reason: { type: 'STRING' } },
        required: ['id', 'reason'],
      },
    },
  },
  required: ['healing', 'antiHealItemId', 'analysis', 'summary', 'starters', 'items'],
}

const answerSchema = z.object({
  antiHealItemId: z.number().int().catch(0),
  healing: z.string().catch(''),
  analysis: z.string().catch(''),
  summary: z.string().catch(''),
  starters: z.array(z.object({ id: z.number().int(), reason: z.string().catch('') })).catch([]),
  items: z.array(z.object({ id: z.number().int(), reason: z.string().catch('') })).catch([]),
})

const clock = (/** @type {number} */ seconds) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/**
 * Asks an AI model (the player's own Gemini key) which items to consider, from the game's live
 * picture, and keeps the answer for the overlay. It reads the Live Client Data API, which holds
 * only what the player sees on the Tab scoreboard. It asks again only when someone's items differ
 * from what it last asked about (after a pause, so a burst of purchases counts once), so the same
 * picture is never sent twice (not after a timer either), never closer together than a set time,
 * never more than a set number of times per game, and never in a hurry after an error.
 *
 * @param {{
 *   clientState: Pick<ClientStateService, 'get' | 'onChange'>,
 *   live: Pick<LiveClient, 'get'>,
 *   gameData: Pick<GameDataService, 'names' | 'itemCatalog' | 'itemTexts' | 'itemFlags' | 'championProfiles' | 'championId' | 'locale'>,
 *   ai: Pick<GeminiClient, 'generateJson'>,
 *   itemMaps?: () => Promise<Map<number, Set<number>> | null>,
 *   championBuild?: (request: { championId: number, mode: string, position?: string }) => Promise<{ ok: boolean, build?: import('../stats/types.js').ChampionBuild, source?: string }>,
 *   settings: Pick<SettingsService, 'get' | 'onChange'>,
 *   now?: () => number,
 *   pollMs?: number,
 *   quietMs?: number,
 *   minGapMs?: number,
 *   maxCalls?: number,
 *   debug?: (message: string, data?: unknown) => void,
 * }} deps
 */
export function createItemAdviceService({
  clientState,
  live,
  gameData,
  ai,
  championBuild = async () => ({ ok: false }),
  itemMaps = async () => null,
  settings,
  now = Date.now,
  pollMs = 3000,
  quietMs = 6000,
  minGapMs = 30_000,
  maxCalls = 40,
  debug = () => {},
}) {
  const emitter = new EventEmitter()
  /** @type {AdviceState} */
  const EMPTY = {
    active: false,
    visible: false,
    held: false,
    summary: '',
    note: '',
    gold: 0,
    labels: LABELS.en,
    items: [],
    error: null,
  }
  let state = EMPTY
  /** @param {Partial<AdviceState>} patch */
  function set(patch) {
    const next = { ...state, ...patch }
    next.visible = next.active && next.held && next.items.length > 0
    if (JSON.stringify(next) === JSON.stringify(state)) return
    state = next
    emitter.emit('change', state)
  }

  /** @type {ReturnType<typeof setInterval> | null} */
  let timer = null
  let busy = false
  // Per game:
  let lastSignature = ''
  let changedAt = 0
  // What the last question was about (empty when it got no answer, so the next picture asks again).
  let askedSignature = ''
  let lastCall = 0
  let calls = 0
  let profileTries = 0
  let blocked = false // the key was refused: wait for the settings to change
  /** @type {{ id: number, name: string, price: number, text?: string, antiHeal?: boolean, tags?: string[], part?: boolean, to?: number[] }[] | null} */
  let catalog = null
  // The last answer, shown to the model next time so the list stays steady.
  /** @type {{ id: number, name: string, reason: string }[]} */
  let previous = []
  /** @type {LiveSnapshot | null} */
  let previousSnapshot = null
  // The popular builds of the player's champion, as prompt lines (read once per game).
  /** @type {string[] | null} */
  let buildLines = null

  function reset() {
    previous = []
    previousSnapshot = null
    buildLines = null
    lastSignature = ''
    changedAt = 0
    askedSignature = ''
    lastCall = 0
    calls = 0
    profileTries = 0
    blocked = false
  }

  /**
   * The popular builds for the player's champion in this mode (OP.GG), or null when there are none
   * (so the next question tries again).
   *
   * @param {LiveSnapshot} snapshot
   * @param {Record<number, string>} names
   * @returns {Promise<string[] | null>}
   */
  async function popularBuild(snapshot, names) {
    const mode = BUILD_MODES[snapshot.mode]
    const me = snapshot.players.find((p) => p.isMe)
    if (!mode || !me) return []
    try {
      const championId = await gameData.championId(me.champion)
      if (championId === null) return null
      const result = await championBuild({
        championId,
        mode,
        ...(mode === 'rift' && opggPosition(me.position) ? { position: me.position } : {}),
      })
      if (!result.ok || !result.build) return null
      return describeBuild(result.build, names, result.source ?? 'OP.GG')
    } catch {
      return null
    }
  }

  /** @param {LiveSnapshot} snapshot */
  async function ask(snapshot) {
    busy = true
    calls++
    lastCall = now()
    askedSignature = itemSignature(snapshot)
    try {
      catalog ??= catalogFor(await gameData.itemCatalog(), await itemMaps(), snapshot.mode)
      if (catalog.length === 0) {
        askedSignature = ''
        set({ error: 'The League client’s item list is not available.' })
        return
      }
      const names = await gameData.names('item')
      const locale = await gameData.locale()
      const language = languageName(locale)
      const { aiApiKey, aiModel } = settings.get()
      const board = [...new Set(snapshot.players.flatMap((p) => p.items))]
      const [texts, flags, profiles] = await Promise.all([
        gameData.itemTexts(board),
        gameData.itemFlags(board),
        gameData.championProfiles(snapshot.players.map((p) => p.champion)),
      ])
      // Without the player's own champion profile the model can mistake its role (it only has a
      // translated name): the client is probably still loading, so try again shortly.
      const self = snapshot.players.find((p) => p.isMe)
      if (self && !profiles[self.champion] && profileTries++ < PROFILE_TRIES) {
        debug('Item advice: waiting for the champion profile', { tries: profileTries })
        askedSignature = ''
        lastCall = 0
        calls--
        return
      }
      buildLines ??= await popularBuild(snapshot, names)
      const changes = previousSnapshot ? describeChanges(previousSnapshot, snapshot, names) : []
      const prompt = buildPrompt(snapshot, catalog, names, {
        texts,
        flags,
        profiles,
        previous,
        changes,
        build: buildLines ?? [],
      })
      const started = now()
      const result = await ai.generateJson({
        apiKey: aiApiKey,
        model: aiModel,
        system: systemFor(language),
        prompt,
        schema: SCHEMA,
      })
      if (!result.ok) {
        debug('Item advice: no answer', { reason: result.reason, message: result.message, calls })
        if (result.reason === 'BAD_KEY' || result.reason === 'NO_KEY') blocked = true
        // Rate limited: do not ask again for a minute.
        if (result.reason === 'RATE_LIMITED') lastCall = now() + 60_000
        askedSignature = ''
        set({ error: result.message })
        return
      }
      const answer = answerSchema.parse(result.data)
      const mine = new Set(snapshot.players.find((p) => p.isMe)?.items ?? [])
      const byId = new Map(catalog.map((item) => [item.id, item]))
      const seen = new Set()
      const items = []
      // The first purchase: affordable starters or components come first.
      const firstPurchase = ![...mine].some((id) => byId.get(id) && !byId.get(id)?.part)
      const starters = (firstPurchase ? answer.starters : [])
        .filter((pick) => {
          const item = byId.get(pick.id)
          return item?.part && item.price <= snapshot.gold
        })
        .slice(0, 2)
      for (const pick of [...starters, ...answer.items]) {
        const item = byId.get(pick.id)
        if (!item || mine.has(item.id) || seen.has(item.id)) continue
        if (item.part && item.price > snapshot.gold) continue // a part the player cannot buy now
        seen.add(item.id)
        items.push({
          id: item.id,
          name: item.name,
          reason: pick.reason.trim().slice(0, 90),
          price: item.price,
        })
        if (items.length === MAX_ITEMS) break
      }
      debug('Item advice: answered', {
        calls,
        ms: now() - started,
        promptChars: prompt.length,
        healing: answer.healing,
        analysis: answer.analysis.slice(0, 300),
        asked: answer.items.map((i) => i.id),
        shown: items.map((i) => i.id),
      })
      // The model rated the enemy's healing and named the item that answers it: make sure it is
      // among the picks (it is the one thing a list made for the champion tends to leave out).
      const anti = byId.get(answer.antiHealItemId)
      const teamHasOne = snapshot.players.some(
        (p) => p.side === 'mine' && p.items.some((id) => flags[id]?.antiHeal),
      )
      if (
        anti?.antiHeal &&
        answer.healing !== 'none' &&
        !teamHasOne &&
        !mine.has(anti.id) &&
        !items.some((i) => i.id === anti.id)
      ) {
        items.splice(Math.min(1, items.length), 0, {
          id: anti.id,
          name: anti.name,
          reason: 'Reduces the enemy’s healing',
          price: anti.price,
        })
        items.length = Math.min(items.length, MAX_ITEMS)
      }
      // Nothing usable: keep what was showing rather than blanking the panel.
      if (items.length === 0) return set({ error: null })
      previous = items.map(({ id, name, reason }) => ({ id, name, reason }))
      previousSnapshot = snapshot
      set({
        items,
        summary: answer.summary.trim().slice(0, 40),
        note: answer.analysis.trim().slice(0, 220),
        gold: snapshot.gold,
        labels: labelsFor(locale),
        error: null,
      })
    } catch (error) {
      askedSignature = ''
      debug('Item advice: failed', { error: /** @type {Error} */ (error)?.message })
      set({ error: 'Could not get advice.' })
    } finally {
      busy = false
    }
  }

  async function tick() {
    if (busy || blocked) return
    let snapshot
    try {
      snapshot = parseSnapshot(await live.get('/liveclientdata/allgamedata'))
    } catch {
      return // the game is loading, or just closed
    }
    if (!snapshot) return
    const at = now()
    const signature = itemSignature(snapshot)
    if (signature !== lastSignature) {
      lastSignature = signature
      changedAt = at
    }
    const due =
      calls < maxCalls &&
      signature !== askedSignature &&
      at - changedAt >= quietMs &&
      at - lastCall >= minGapMs
    if (due) await ask(snapshot)
  }

  function evaluate() {
    const s = settings.get()
    const phase = clientState.get().phase
    const on = s.itemAdvice && s.aiApiKey !== '' && phase !== null && IN_GAME_PHASES.has(phase)
    if (on && !timer) {
      reset()
      set({ active: true, error: null })
      timer = setInterval(() => void tick(), pollMs)
      timer.unref?.()
    } else if (!on && timer) {
      clearInterval(timer)
      timer = null
      reset()
      state = EMPTY
      emitter.emit('change', state)
    } else if (on) {
      blocked = false // the settings changed: the key may have too
    }
  }
  clientState.onChange(evaluate)
  settings.onChange(evaluate)
  evaluate()

  return {
    /** @returns {AdviceState} */
    get: () => state,
    /** @param {(state: AdviceState) => void} listener @returns {() => void} */
    onChange(listener) {
      emitter.on('change', listener)
      return () => emitter.off('change', listener)
    },
    /** The show key went down or up: the panel is on screen only while it is held. */
    setHeld(/** @type {boolean} */ held) {
      set({ held: state.active && held })
    },
    /**
     * Asks the model something tiny with the saved key and model, to tell the player whether the
     * connection works. Works any time, in a game or not.
     *
     * @returns {Promise<{ ok: boolean, message: string }>}
     */
    async testConnection() {
      const { aiApiKey, aiModel } = settings.get()
      if (!aiApiKey) return { ok: false, message: 'Add an API key first.' }
      const started = now()
      const result = await ai.generateJson({
        apiKey: aiApiKey,
        model: aiModel,
        system: 'Reply with the JSON {"reply":"ok"}.',
        prompt: 'ping',
        schema: { type: 'OBJECT', properties: { reply: { type: 'STRING' } }, required: ['reply'] },
        maxOutputTokens: 512,
      })
      debug('Item advice: connection test', { ok: result.ok, ms: now() - started })
      return result.ok
        ? { ok: true, message: `Connected to ${aiModel} (${now() - started} ms).` }
        : { ok: false, message: result.message }
    },
    tick,
    stop() {
      if (timer) clearInterval(timer)
      timer = null
    },
  }
}

/**
 * The most played builds of a champion as prompt lines.
 *
 * @param {import('../stats/types.js').ChampionBuild} build
 * @param {Record<number, string>} names  Item names by id.
 * @param {string} source  Where the build is from (`OP.GG`, `arammayhem.com`).
 * @returns {string[]}
 */
export function describeBuild(build, names, source) {
  const row = (/** @type {import('../stats/types.js').BuildOption} */ o) => {
    const items = o.ids.map((id) => names[id] ?? 'item').join(' + ')
    const win =
      o.winRate === null || o.winRate === undefined ? '' : `, won ${Math.round(o.winRate * 100)}%`
    return `${items} (played ${Math.round(o.pickRate * 100)}%${win})`
  }
  /** @type {[string, import('../stats/types.js').BuildOption[], number][]} */
  const groups = [
    ['Starting items', build.starterItems, 2],
    ['Core builds', build.coreItems, 3],
    ['Boots', build.boots, 2],
    ['Last items (late picks)', build.lastItems, 6],
  ]
  const lines = groups
    .filter(([, options]) => options.length > 0)
    .map(([label, options, n]) => `  ${label}: ${options.slice(0, n).map(row).join('; ')}`)
  return lines.length
    ? [
        `Popular builds for my champion (${source}${source === 'OP.GG' ? `, ${build.games} games, Emerald+` : ''}):`,
        ...lines,
      ]
    : []
}

/**
 * What differs between two pictures of the same game, one line each: items bought or sold, kills
 * and the player's gold.
 *
 * @param {LiveSnapshot} before
 * @param {LiveSnapshot} after
 * @param {Record<number, string>} names  Item names by id.
 * @returns {string[]}
 */
export function describeChanges(before, after, names) {
  const label = (/** @type {import('../live/snapshot.js').LivePlayer} */ p) =>
    p.isMe ? 'Me' : `${p.side === 'mine' ? 'Ally' : 'Enemy'} ${p.champion}`
  const diff = (/** @type {number[]} */ from, /** @type {number[]} */ to) => {
    const rest = [...from]
    const added = []
    for (const id of to) {
      const at = rest.indexOf(id)
      if (at === -1) added.push(id)
      else rest.splice(at, 1)
    }
    return { added, removed: rest }
  }
  const list = (/** @type {number[]} */ ids) => ids.map((id) => names[id] ?? 'item').join(', ')
  /** @type {string[]} */
  const out = []
  after.players.forEach((player, i) => {
    const old = before.players[i]
    if (!old || old.champion !== player.champion) return
    const { added, removed } = diff(old.items, player.items)
    const parts = []
    if (added.length) parts.push(`bought ${list(added)}`)
    if (removed.length) parts.push(`sold or lost ${list(removed)}`)
    if (player.kills > old.kills) parts.push(`${player.kills - old.kills} more kills`)
    if (parts.length) out.push(`${label(player)} ${parts.join(', ')}`)
  })
  if (after.gold !== before.gold) out.push(`My gold ${before.gold} -> ${after.gold}`)
  return out
}

/**
 * The picture of the game as text for the model: names, numbers, nothing about the people.
 *
 * @param {LiveSnapshot} snapshot
 * @param {{ id: number, name: string, price: number, text?: string, part?: boolean, to?: number[] }[]} catalog
 * @param {Record<number, string>} names  Item names by id.
 * @param {{
 *   texts?: Record<number, string>,
 *   flags?: Record<number, import('./game-data-service.js').ItemFlags>,
 *   profiles?: Record<string, import('./game-data-service.js').ChampionProfile>,
 *   previous?: { id: number, name: string, reason: string }[],
 *   changes?: string[],
 *   build?: string[],
 * }} [extra]  texts: what items on the board do; profiles: champions by name; previous: the last
 *   suggestions.
 */
export function buildPrompt(
  snapshot,
  catalog,
  names,
  { texts = {}, flags = {}, profiles = {}, previous = [], changes = [], build = [] } = {},
) {
  const items = (/** @type {number[]} */ ids) =>
    ids.length ? ids.map((id) => `${names[id] ?? 'item'}(${id})`).join(', ') : 'none'
  const profile = (/** @type {string} */ champion) => {
    const p = profiles[champion]
    if (!p) return ''
    const roles = p.roles.length ? `${p.roles.join('/')}, ` : ''
    return ` [${roles}${p.attackType}, ${p.damageType} damage, dmg ${p.damage} dur ${p.durability} cc ${p.crowdControl} mob ${p.mobility} util ${p.utility}]`
  }
  const line = (/** @type {import('../live/snapshot.js').LivePlayer} */ p) =>
    `${p.champion}${profiles[p.champion]?.alias ? ` (${profiles[p.champion].alias})` : ''}${profile(p.champion)} L${p.level} ${p.kills}/${p.deaths}/${p.assists}${p.isDead ? ' dead' : ''}: ${items(p.items)}`
  const me = snapshot.players.find((p) => p.isMe)
  const stats = Object.entries(snapshot.stats)
    .map(([key, value]) => `${key} ${value}`)
    .join(', ')
  const inCatalog = new Set(catalog.map((item) => item.id))
  // Starters and components, only for the first purchase (the player has no finished item yet).
  const finals = new Set(catalog.filter((item) => !item.part).map((item) => item.id))
  const first = !me?.items.some((id) => finals.has(id))
  const parts = first ? catalog.filter((item) => item.part) : []
  // Who already reduces healing, and who has lifesteal or omnivamp (from the items on the board).
  const who = (
    /** @type {(p: import('../live/snapshot.js').LivePlayer) => boolean} */ keep,
    /** @type {'antiHeal' | 'heals' | 'armor' | 'magicResist'} */ flag,
  ) =>
    snapshot.players
      .filter(keep)
      .flatMap((p) =>
        p.items
          .filter((id) => flags[id]?.[flag])
          .map((id) => `${p.champion} (${names[id] ?? 'item'})`),
      )
      .join(', ') || 'none'
  const mineSide = (/** @type {import('../live/snapshot.js').LivePlayer} */ p) => p.side === 'mine'
  const enemySide = (/** @type {import('../live/snapshot.js').LivePlayer} */ p) =>
    p.side === 'enemy'
  // The enemy team in numbers, so the model does not have to count.
  const enemies = snapshot.players.filter(enemySide)
  const enemyProfiles = enemies.map((p) => profiles[p.champion]).filter((p) => p !== undefined)
  const count = (
    /** @type {(p: import('./game-data-service.js').ChampionProfile) => boolean} */ f,
  ) => enemyProfiles.filter(f).length
  const itemCount = (/** @type {'heals' | 'armor' | 'magicResist'} */ flag) =>
    enemies.reduce((sum, p) => sum + p.items.filter((id) => flags[id]?.[flag]).length, 0)
  const enemySummary = enemyProfiles.length
    ? `Enemy summary: ${enemyProfiles.length} champions known; tanks ${count((p) => p.roles.includes('tank'))}, ` +
      `high durability (3) ${count((p) => p.durability >= 3)}; main damage physical ${count((p) => p.damageType === 'physical')}, ` +
      `magic ${count((p) => p.damageType === 'magic')}, mixed ${count((p) => p.damageType === 'mixed')}; ` +
      `crowd control ratings total ${enemyProfiles.reduce((sum, p) => sum + p.crowdControl, 0)}; ` +
      `enemy items: armor ${itemCount('armor')}, magic resist ${itemCount('magicResist')}, lifesteal or omnivamp ${itemCount('heals')}.`
    : ''
  // Items on the board that are not in the catalog (components, boots): the catalog already says
  // what the rest do.
  const others = Object.entries(texts)
    .filter(([id]) => !inCatalog.has(Number(id)))
    .map(([id, text]) => `${names[Number(id)] ?? 'item'}(${id}): ${text}`)
  return [
    `Mode ${snapshot.mode}, time ${clock(snapshot.time)}, my gold ${snapshot.gold}.`,
    'Champion profile: roles, melee or ranged, main damage type, then ratings 0-3 for damage (dmg), durability (dur), crowd control (cc), mobility (mob), utility (util).',
    `Me (the player; all suggestions are for this champion): ${me ? line(me) : 'unknown'}`,
    `My stats: ${stats || 'unknown'}`,
    'My team:',
    ...snapshot.players.filter((p) => p.side === 'mine' && !p.isMe).map(line),
    'Enemy team:',
    ...snapshot.players.filter((p) => p.side === 'enemy').map(line),
    ...(enemySummary ? [enemySummary] : []),
    ...build,
    `Reduces healing already on my team: ${who(mineSide, 'antiHeal')}`,
    `Lifesteal or omnivamp items on the enemy team: ${who(enemySide, 'heals')}`,
    ...(others.length ? ['Other items on the board (what they do):', ...others] : []),
    ...(previous.length
      ? ['Your previous suggestions:', ...previous.map((p) => `${p.name}(${p.id}): ${p.reason}`)]
      : []),
    ...(previous.length && changes.length ? ['Changes since then:', ...changes] : []),
    'Catalog (id name price [what it gives]: what it does):',
    catalog
      .filter((item) => !item.part)
      .map(
        (item) =>
          `${item.id} ${item.name} ${item.price}${tagText(item)}${item.text ? `: ${item.text}` : ''}`,
      )
      .join('\n'),
    ...(parts.length
      ? [
          'Components and starters (id name price [what it gives] -> builds into: what it does):',
          parts
            .map((item) => {
              const into = (item.to ?? [])
                .filter((id) => inCatalog.has(id))
                .slice(0, 5)
                .map((id) => names[id] ?? 'item')
              return `${item.id} ${item.name} ${item.price}${tagText(item)}${into.length ? ` -> ${into.join(', ')}` : ''}${item.text ? `: ${item.text}` : ''}`
            })
            .join('\n'),
        ]
      : []),
  ].join('\n')
}

/** @param {{ antiHeal?: boolean, tags?: string[] }} item */
function tagText(item) {
  const tags = [...(item.antiHeal ? ['reduces healing'] : []), ...(item.tags ?? [])]
  return tags.length ? ` [${tags.join(', ')}]` : ''
}

/** @typedef {ReturnType<typeof createItemAdviceService>} ItemAdviceService */
