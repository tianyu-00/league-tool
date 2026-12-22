import { describe, expect, it, vi } from 'vitest'
import { createBuildImportService, placeSpells } from './build-import-service.js'

// Spells the client allows in Mayhem (KIWI) on the live client: Cleanse, Flash, Ghost, Heal,
// Clarity, Ignite, Barrier, Mark. Exhaust (3) is normal ARAM only.
const MAYHEM_SPELLS = [1, 4, 6, 7, 13, 14, 21, 32]
// Summoner's Rift has Exhaust and Smite as well.
const RIFT_SPELLS = [1, 3, 4, 6, 7, 11, 12, 14, 21]
const spellsFor = (gameMode) => (gameMode === 'CLASSIC' ? RIFT_SPELLS : MAYHEM_SPELLS)
const EXHAUST = 3
const FLASH = 4
const GHOST = 6
const HEAL = 7

const option = (ids) => ({ ids, games: 100, pickRate: 0.1, winRate: 0.5 })
// Normal ARAM data, most played first: its favourite pair includes Exhaust.
const BUILD = {
  summonerSpells: [option([EXHAUST, FLASH]), option([FLASH, GHOST]), option([FLASH, HEAL])],
}
const me = (position) => ({
  team: 'mine',
  kind: 'player',
  isMe: true,
  championId: 22,
  position,
  puuid: 'me',
  gameName: 'Me',
  tagLine: 'EUW',
})
const IN_MAYHEM = {
  active: true,
  queueId: 2400,
  mayhem: true,
  championId: 26,
  phase: 'FINALIZATION',
  players: [me(null)],
}
// A ranked solo champion select on Summoner's Rift: the player is the support.
const IN_RIFT = { ...IN_MAYHEM, queueId: 420, mayhem: false, players: [me('utility')] }
// Arena has a build but no spells or runes.
const IN_ARENA = { ...IN_MAYHEM, queueId: 1700, mayhem: false, arena: true }
// A queue the automations do not know (TFT).
const IN_TFT = { ...IN_MAYHEM, queueId: 1090, mayhem: false }
const OUTSIDE = {
  active: false,
  queueId: null,
  mayhem: false,
  championId: null,
  phase: null,
  players: [],
}
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

function setup({
  state = OUTSIDE,
  auto = false,
  autoItems = false,
  autoRunes = false,
  chatNote = false,
  rooms = [{ id: 'abc@champ-select.eu1.pvp.net', type: 'championSelect' }],
  flashKey = 'keep',
  current = { spell1Id: 32, spell2Id: FLASH },
} = {}) {
  let champState = state
  let enabled = auto
  const champListeners = []
  const settingsListeners = []
  const lcu = {
    get: vi.fn(async (uri) => (uri === '/lol-chat/v1/conversations' ? rooms : current)),
    patch: vi.fn(async () => ({})),
    post: vi.fn(async () => ({})),
  }
  const stats = { opgg: { getBuild: vi.fn(async () => BUILD) } }
  const log = vi.fn()
  const itemSets = { importItemSet: vi.fn(async () => ({ ok: true, title: 'x' })) }
  const runes = { importRunes: vi.fn(async () => ({ ok: true, title: 'x', page: 1 })) }
  const service = createBuildImportService({
    lcu,
    champSelect: {
      get: () => champState,
      onChange: (fn) => (champListeners.push(fn), () => {}),
    },
    gameData: {
      spellsForMode: vi.fn(async (gameMode) => spellsFor(gameMode)),
      names: vi.fn(async (kind) =>
        kind === 'champion'
          ? { 26: 'Zilean', 89: 'Leona' }
          : { 3: 'Exhaust', 4: 'Flash', 6: 'Ghost', 7: 'Heal' },
      ),
    },
    stats,
    settings: {
      get: () => ({
        mayhemAutoSpells: enabled,
        mayhemAutoItems: autoItems,
        autoRunes,
        mayhemChatNote: chatNote,
        flashKey,
      }),
      onChange: (fn) => (settingsListeners.push(fn), () => {}),
    },
    itemSets,
    runes,
    log,
  })
  return {
    service,
    itemSets,
    runes,
    lcu,
    stats,
    log,
    /** The champion select changes: the service is told, as main does. */
    champSelect(next) {
      champState = { ...champState, ...next }
      for (const listener of champListeners) listener(champState)
    },
    setting(next) {
      enabled = next
      for (const listener of settingsListeners) listener({ mayhemAutoSpells: next })
    },
  }
}

describe('placeSpells', () => {
  it('keeps Flash on the key it is on (F by default), the other spell on the other key', () => {
    expect(placeSpells([FLASH, GHOST], { spell1Id: 32, spell2Id: FLASH })).toEqual({
      spell1Id: GHOST,
      spell2Id: FLASH,
    })
    expect(placeSpells([GHOST, FLASH], null)).toEqual({ spell1Id: GHOST, spell2Id: FLASH })
    // The player keeps Flash on D: that stays.
    expect(placeSpells([FLASH, HEAL], { spell1Id: FLASH, spell2Id: 32 })).toEqual({
      spell1Id: FLASH,
      spell2Id: HEAL,
    })
  })

  it('puts Flash on the key the player chose, wherever it is now', () => {
    const onF = { spell1Id: GHOST, spell2Id: FLASH }
    const onD = { spell1Id: FLASH, spell2Id: GHOST }
    expect(placeSpells([FLASH, HEAL], onF, 'D')).toEqual({ spell1Id: FLASH, spell2Id: HEAL })
    expect(placeSpells([FLASH, HEAL], onD, 'F')).toEqual({ spell1Id: HEAL, spell2Id: FLASH })
    expect(placeSpells([HEAL, FLASH], null, 'D')).toEqual({ spell1Id: FLASH, spell2Id: HEAL })
    expect(placeSpells([HEAL, FLASH], null, 'F')).toEqual({ spell1Id: HEAL, spell2Id: FLASH })
  })

  it('leaves a pair without Flash in the order given, or the player’s own if they have both', () => {
    expect(placeSpells([13, 14], { spell1Id: 14, spell2Id: 13 }, 'D')).toEqual({
      spell1Id: 14,
      spell2Id: 13,
    })
  })

  it('leaves a pair without Flash in the order given when they do not have both', () => {
    expect(placeSpells([13, 14], { spell1Id: 32, spell2Id: FLASH })).toEqual({
      spell1Id: 13,
      spell2Id: 14,
    })
  })
})

describe('setting the spells with the button', () => {
  it('sets the spells during a Mayhem champion select, with Flash where the player has it', async () => {
    const { service, lcu } = setup({ state: IN_MAYHEM })
    expect(await service.applySpells(FLASH, GHOST)).toEqual({ ok: true, changed: true })
    expect(lcu.patch).toHaveBeenCalledWith('/lol-champ-select/v1/session/my-selection', {
      spell1Id: GHOST,
      spell2Id: FLASH,
    })
  })

  it('moves Flash to the chosen key even when the player already has the two spells', async () => {
    const swapped = { spell1Id: GHOST, spell2Id: FLASH } // Flash on F, they want it on D
    const { service, lcu } = setup({ state: IN_MAYHEM, current: swapped, flashKey: 'D' })
    expect(await service.applySpells(FLASH, GHOST)).toEqual({ ok: true, changed: true })
    expect(lcu.patch).toHaveBeenCalledWith('/lol-champ-select/v1/session/my-selection', {
      spell1Id: FLASH,
      spell2Id: GHOST,
    })
    // Already how they want it: nothing to send.
    const settled = setup({ state: IN_MAYHEM, current: swapped, flashKey: 'F' })
    expect(await settled.service.applySpells(FLASH, GHOST)).toEqual({ ok: true, changed: false })
    expect(settled.lcu.patch).not.toHaveBeenCalled()
  })

  it('does nothing when the player already has those two spells on the right keys', async () => {
    const { service, lcu } = setup({
      state: IN_MAYHEM,
      current: { spell1Id: FLASH, spell2Id: GHOST },
    })
    expect(await service.applySpells(GHOST, FLASH)).toEqual({ ok: true, changed: false })
    expect(lcu.patch).not.toHaveBeenCalled()
  })

  it.each([
    ['outside a champion select', OUTSIDE, FLASH, GHOST, 'NOT_IN_CHAMP_SELECT'],
    ['in a queue without builds', IN_TFT, FLASH, GHOST, 'NOT_IN_CHAMP_SELECT'],
    ['in Arena, which has no summoner spells', IN_ARENA, FLASH, GHOST, 'NOT_IN_CHAMP_SELECT'],
    [
      'after the champion select ends',
      { ...IN_MAYHEM, phase: 'GAME_STARTING' },
      FLASH,
      GHOST,
      'TOO_LATE',
    ],
    ['with a spell Mayhem does not have', IN_MAYHEM, EXHAUST, FLASH, 'INVALID_INPUT'],
    ['with a spell that does not exist', IN_MAYHEM, 9999, FLASH, 'INVALID_INPUT'],
    ['with the same spell twice', IN_MAYHEM, FLASH, FLASH, 'INVALID_INPUT'],
    ['with ids that are not numbers', IN_MAYHEM, '4', '6', 'INVALID_INPUT'],
    ['with missing ids', IN_MAYHEM, undefined, null, 'INVALID_INPUT'],
    ['with a negative id', IN_MAYHEM, -4, GHOST, 'INVALID_INPUT'],
  ])('refuses %s without touching the client', async (_, state, a, b, code) => {
    const { service, lcu } = setup({ state })
    expect(await service.applySpells(a, b)).toMatchObject({ ok: false, error: { code } })
    expect(lcu.patch).not.toHaveBeenCalled()
  })

  it('reports it plainly when the client does not accept the spells', async () => {
    const { service, lcu } = setup({ state: IN_MAYHEM })
    lcu.patch.mockRejectedValue(new Error('500 secret detail'))
    const result = await service.applySpells(FLASH, GHOST)
    expect(result).toEqual({
      ok: false,
      error: { code: 'FAILED', message: 'The League client did not accept those summoner spells.' },
    })
  })
})

describe('setting the spells by itself', () => {
  const patched = (lcu) => lcu.patch.mock.calls.map(([, body]) => body)

  it('does nothing unless the player turned it on', async () => {
    const { champSelect, lcu, stats } = setup()
    champSelect(IN_MAYHEM)
    await flush()
    expect(stats.opgg.getBuild).not.toHaveBeenCalled()
    expect(lcu.patch).not.toHaveBeenCalled()
  })

  it('sets the most played pair Mayhem allows, skipping a favourite that has Exhaust', async () => {
    const { champSelect, lcu, stats } = setup({ auto: true })
    champSelect(IN_MAYHEM)
    await vi.waitFor(() => expect(lcu.patch).toHaveBeenCalledTimes(1))
    expect(stats.opgg.getBuild).toHaveBeenCalledWith(26, { mode: 'aram', position: null })
    expect(patched(lcu)).toEqual([{ spell1Id: GHOST, spell2Id: FLASH }])
  })

  it('sets each champion once, and again after a swap or in a later champion select', async () => {
    const { champSelect, lcu } = setup({ auto: true })
    champSelect(IN_MAYHEM)
    await vi.waitFor(() => expect(lcu.patch).toHaveBeenCalledTimes(1))
    champSelect({ phase: 'FINALIZATION' }) // another update, same champion
    champSelect({ championId: 26 })
    await flush()
    expect(lcu.patch).toHaveBeenCalledTimes(1)

    champSelect({ championId: 89 }) // bench swap
    await vi.waitFor(() => expect(lcu.patch).toHaveBeenCalledTimes(2))

    champSelect(OUTSIDE) // the champion select ends
    champSelect(IN_MAYHEM) // the next one, with the champion from before
    await vi.waitFor(() => expect(lcu.patch).toHaveBeenCalledTimes(3))
  })

  it('stays out of other modes, before a champion is assigned and once the game is starting', async () => {
    const { champSelect, lcu, stats } = setup({ auto: true })
    champSelect(IN_TFT)
    champSelect({ ...IN_MAYHEM, championId: null })
    champSelect({ ...IN_MAYHEM, phase: 'GAME_STARTING' })
    await flush()
    expect(stats.opgg.getBuild).not.toHaveBeenCalled()
    expect(lcu.patch).not.toHaveBeenCalled()
  })

  it('applies to the current champion when the setting is turned on during a champion select', async () => {
    const { champSelect, setting, lcu } = setup({ state: IN_MAYHEM })
    champSelect({})
    await flush()
    expect(lcu.patch).not.toHaveBeenCalled()
    setting(true)
    await vi.waitFor(() => expect(lcu.patch).toHaveBeenCalledTimes(1))
  })

  it('drops the result if the champion changed while the build was loading', async () => {
    const { champSelect, lcu, stats } = setup({ auto: true })
    let finish
    stats.opgg.getBuild.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
    champSelect(IN_MAYHEM) // starts loading Zilean's build
    await flush()
    champSelect({ championId: 89 }) // swapped away before it arrived
    finish(BUILD)
    await vi.waitFor(() => expect(lcu.patch).toHaveBeenCalledTimes(1))
    // Only the champion the player has now got spells; the stale answer was dropped.
    expect(stats.opgg.getBuild.mock.calls.map(([id]) => id)).toEqual([26, 89])
    expect(lcu.patch).toHaveBeenCalledTimes(1)
  })

  it('logs and carries on when the build cannot be loaded or the client refuses', async () => {
    const { champSelect, lcu, stats, log } = setup({ auto: true })
    stats.opgg.getBuild.mockRejectedValueOnce(new Error('offline'))
    champSelect(IN_MAYHEM)
    await vi.waitFor(() => expect(log).toHaveBeenCalledTimes(1))
    expect(lcu.patch).not.toHaveBeenCalled()

    lcu.patch.mockRejectedValueOnce(new Error('refused'))
    champSelect({ championId: 89 })
    await vi.waitFor(() => expect(log).toHaveBeenCalledTimes(2))
    expect(log.mock.calls[1][0]).toMatch(/Could not set/)
  })
})

describe('importing the item set by itself', () => {
  it('imports each champion once, again after a swap, only when turned on', async () => {
    const off = setup()
    off.champSelect(IN_MAYHEM)
    await flush()
    expect(off.itemSets.importItemSet).not.toHaveBeenCalled()

    const { champSelect, itemSets, lcu } = setup({ autoItems: true })
    champSelect(IN_MAYHEM)
    await flush()
    champSelect({ phase: 'FINALIZATION' })
    champSelect({ championId: 89 })
    await flush()
    expect(itemSets.importItemSet.mock.calls.map(([id]) => id)).toEqual([26, 89])
    expect(lcu.patch).not.toHaveBeenCalled() // spells are a separate setting
    champSelect(IN_TFT)
    champSelect({ phase: 'GAME_STARTING' })
    await flush()
    expect(itemSets.importItemSet).toHaveBeenCalledTimes(2)
  })
})

describe('the builds in every mode', () => {
  const calls = (mock) => mock.mock.calls.map(([id, target]) => [id, target])

  it('sets the spells for Summoner’s Rift in the player’s role, with the spells the mode has', async () => {
    const { champSelect, lcu, stats } = setup({ auto: true })
    stats.opgg.getBuild.mockResolvedValue({
      summonerSpells: [option([EXHAUST, HEAL]), option([FLASH, GHOST])],
    })
    champSelect(IN_RIFT)
    await vi.waitFor(() => expect(lcu.patch).toHaveBeenCalledTimes(1))
    expect(stats.opgg.getBuild).toHaveBeenCalledWith(26, { mode: 'ranked', position: 'support' })
    // Exhaust is a Summoner's Rift spell: the favourite pair is used as it is
    expect(lcu.patch.mock.calls[0][1]).toEqual({ spell1Id: EXHAUST, spell2Id: HEAL })
  })

  it('imports the item set for the mode and the map', async () => {
    const rift = setup({ autoItems: true })
    rift.champSelect(IN_RIFT)
    await flush()
    expect(rift.itemSets.importItemSet).toHaveBeenCalledWith(
      26,
      { opgg: 'ranked', position: 'support', mapId: 11, mayhem: false },
      { announce: false },
    )
    const aram = setup({ autoItems: true })
    aram.champSelect({ ...IN_MAYHEM, queueId: 450, mayhem: false })
    await flush()
    expect(aram.itemSets.importItemSet).toHaveBeenCalledWith(
      26,
      { opgg: 'aram', position: null, mapId: 12, mayhem: false },
      { announce: false },
    )
    // Arena: its own build and map, and no spells or runes set.
    const arena = setup({ auto: true, autoItems: true, autoRunes: true })
    arena.champSelect(IN_ARENA)
    await flush()
    expect(arena.itemSets.importItemSet).toHaveBeenCalledWith(
      26,
      { opgg: 'arena', position: null, mapId: 30, mayhem: false },
      { announce: false },
    )
    expect(arena.lcu.patch).not.toHaveBeenCalled()
    expect(arena.stats.opgg.getBuild).not.toHaveBeenCalled()
    expect(arena.runes.importRunes).not.toHaveBeenCalled()
    const mayhem = setup({ autoItems: true })
    mayhem.champSelect(IN_MAYHEM)
    await flush()
    expect(mayhem.itemSets.importItemSet).toHaveBeenCalledWith(
      26,
      expect.objectContaining({ mapId: 12 }),
      { announce: false },
    )
  })

  it('sets the runes where the game has runes, only when turned on, and not in Mayhem', async () => {
    const off = setup()
    off.champSelect(IN_RIFT)
    await flush()
    expect(off.runes.importRunes).not.toHaveBeenCalled()

    const rift = setup({ autoRunes: true })
    rift.champSelect(IN_RIFT)
    await vi.waitFor(() => expect(rift.runes.importRunes).toHaveBeenCalledTimes(1))
    expect(rift.runes.importRunes).toHaveBeenCalledWith(
      26,
      { opgg: 'ranked', position: 'support' },
      { announce: false },
    )

    const aram = setup({ autoRunes: true })
    aram.champSelect({ ...IN_MAYHEM, queueId: 450, mayhem: false })
    await vi.waitFor(() => expect(aram.runes.importRunes).toHaveBeenCalledTimes(1))
    expect(aram.runes.importRunes).toHaveBeenCalledWith(
      26,
      { opgg: 'aram', position: null },
      { announce: false },
    )

    const mayhem = setup({ autoRunes: true })
    mayhem.champSelect(IN_MAYHEM) // Mayhem has no runes
    await flush()
    expect(mayhem.runes.importRunes).not.toHaveBeenCalled()
  })

  it('works out the role from the champion when the client gives none', async () => {
    const { champSelect, itemSets, stats } = setup({ autoItems: true })
    stats.opgg.getBuild.mockImplementation(async (id, { position }) => ({
      summonerSpells: [],
      positions: position === 'top' ? [{ position: 'ADC', roleRate: 0.85 }] : [],
    }))
    champSelect({ ...IN_RIFT, players: [me('')] })
    await vi.waitFor(() => expect(itemSets.importItemSet).toHaveBeenCalledTimes(1))
    expect(itemSets.importItemSet).toHaveBeenCalledWith(
      26,
      { opgg: 'ranked', position: 'adc', mapId: 11, mayhem: false },
      { announce: false },
    )
    expect(calls(stats.opgg.getBuild)[0]).toEqual([26, { mode: 'ranked', position: 'top' }])
  })

  it('does it again when the role changes, and once per champion and role otherwise', async () => {
    const { champSelect, runes } = setup({ autoRunes: true })
    champSelect(IN_RIFT)
    champSelect({ phase: 'BAN_PICK' }) // another update, same champion and role
    await vi.waitFor(() => expect(runes.importRunes).toHaveBeenCalledTimes(1))
    champSelect({ players: [me('middle')] }) // swapped to another role
    await vi.waitFor(() => expect(runes.importRunes).toHaveBeenCalledTimes(2))
    expect(runes.importRunes.mock.calls[1][1]).toEqual({ opgg: 'ranked', position: 'mid' })
    champSelect({ players: [me('middle')] })
    await flush()
    expect(runes.importRunes).toHaveBeenCalledTimes(2)
  })

  it('does nothing in a queue without builds', async () => {
    const t = setup({ auto: true, autoItems: true, autoRunes: true })
    t.champSelect(IN_TFT)
    await flush()
    expect(t.stats.opgg.getBuild).not.toHaveBeenCalled()
    expect(t.itemSets.importItemSet).not.toHaveBeenCalled()
    expect(t.runes.importRunes).not.toHaveBeenCalled()
  })
})

describe('the one line in the chat', () => {
  const posted = (lcu) => lcu.post.mock.calls.map(([, body]) => body)
  const ROOM = '/lol-chat/v1/conversations/abc@champ-select.eu1.pvp.net/messages'

  it('says what was set up in a single message, however many things were', async () => {
    const t = setup({ auto: true, autoItems: true, autoRunes: true, chatNote: true })
    t.stats.opgg.getBuild.mockResolvedValue({
      summonerSpells: [option([EXHAUST, HEAL])],
    })
    t.champSelect(IN_RIFT)
    await vi.waitFor(() => expect(t.lcu.post).toHaveBeenCalledTimes(1))
    await flush()
    expect(t.lcu.post).toHaveBeenCalledTimes(1) // one send, not one per import
    expect(t.lcu.post.mock.calls[0][0]).toBe(ROOM)
    expect(posted(t.lcu)).toEqual([
      {
        body: '[League Tool] Zilean - Summoner Spells ✔, Runes ✔, Item Set ✔',
        type: 'celebration',
      },
    ])
    // the others do not send their own lines when called for this
    for (const call of t.itemSets.importItemSet.mock.calls)
      expect(call[2]).toEqual({ announce: false })
    for (const call of t.runes.importRunes.mock.calls) expect(call[2]).toEqual({ announce: false })
  })

  it('names only what worked, and sends nothing when nothing did', async () => {
    const some = setup({ autoItems: true, autoRunes: true, chatNote: true })
    some.itemSets.importItemSet.mockResolvedValue({
      ok: false,
      error: { code: 'FAILED', message: 'no' },
    })
    some.champSelect(IN_RIFT)
    await vi.waitFor(() => expect(some.lcu.post).toHaveBeenCalledTimes(1))
    expect(posted(some.lcu)[0].body).toBe('[League Tool] Zilean - Runes ✔')

    const none = setup({ autoItems: true, chatNote: true })
    none.itemSets.importItemSet.mockResolvedValue({
      ok: false,
      error: { code: 'FAILED', message: 'no' },
    })
    none.champSelect(IN_RIFT)
    await flush()
    await flush()
    expect(none.lcu.post).not.toHaveBeenCalled()
  })

  it('sends nothing when the chat note is off', async () => {
    const t = setup({ auto: true, autoItems: true, autoRunes: true })
    t.champSelect(IN_RIFT)
    await flush()
    await flush()
    expect(t.lcu.post).not.toHaveBeenCalled()
  })

  it('says it again after a swap, once for each pick', async () => {
    const t = setup({ autoItems: true, chatNote: true })
    t.champSelect(IN_RIFT)
    await vi.waitFor(() => expect(t.lcu.post).toHaveBeenCalledTimes(1))
    t.champSelect({ championId: 89 })
    await vi.waitFor(() => expect(t.lcu.post).toHaveBeenCalledTimes(2))
    expect(posted(t.lcu)[1].body).toBe('[League Tool] Leona - Item Set ✔')
  })

  it('the Use button on its own says which spells it set', async () => {
    const t = setup({ state: IN_RIFT, chatNote: true })
    await t.service.applySpells(FLASH, GHOST)
    expect(posted(t.lcu)).toEqual([
      { body: '[League Tool] Zilean - Summoner Spells ✔', type: 'celebration' },
    ])
  })
})
