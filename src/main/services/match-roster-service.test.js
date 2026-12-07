import { describe, expect, it, vi } from 'vitest'
import {
  createMatchRosterService,
  gamePlayers,
  inShownOrder,
  keepKnownNames,
  parseGameTeams,
  parseLivePlayers,
} from './match-roster-service.js'

const csPlayer = (cellId, team, over = {}) => ({
  cellId,
  team,
  kind: 'player',
  isMe: false,
  championId: 10 + cellId,
  position: null,
  puuid: `p${cellId}`,
  gameName: `Name${cellId}`,
  tagLine: 'EUW',
  ...over,
})
const HIDDEN = { kind: 'hidden', puuid: null, gameName: null, tagLine: null, championId: null }
const CS = {
  active: true,
  queueId: 2400,
  mayhem: true,
  championId: 10,
  phase: 'BAN_PICK',
  players: [
    csPlayer(0, 'mine', { isMe: true }),
    csPlayer(1, 'mine'),
    csPlayer(5, 'theirs', HIDDEN),
  ],
}
const rosterPlayer = (team, gameName, over = {}) => ({
  team,
  kind: 'player',
  isMe: false,
  championId: 1,
  position: null,
  puuid: gameName ? `puuid-${gameName}` : null,
  gameName,
  tagLine: gameName ? 'EUW' : null,
  ...over,
})
const SUMMARY = (over = {}) => ({
  gameId: 7,
  mode: 'KIWI',
  queueType: 'KIWI',
  players: [rosterPlayer('mine', 'Me', { isMe: true }), rosterPlayer('theirs', 'Foe')],
  ...over,
})

// What the client's gameflow session lists during a game: both teams with ids and champions but no
// names (docs/lcu.md). Player p0 (the champion select's cell 0, "Me") is in team two here.
const entry = (puuid, championId, summonerId = 1) => ({
  puuid,
  championId,
  summonerId,
  summonerName: '',
})
const SESSION = {
  gameData: {
    queue: { id: 2400 },
    teamOne: [entry('foe1', 201), entry('foe2', 202), entry('bot9', 203, 0)],
    teamTwo: [entry('p1', 311), entry('p0', 310), entry('stranger', 399)],
  },
}

// The game's own player list (Live Client Data): names as the game shows them. Shaped like a real
// one; names invented. The player list names everyone on both teams.
const live = (riotId, championName, team, over = {}) => {
  const [gameName, tagLine] = riotId.split('#')
  return {
    rawChampionName: `game_character_displayname_${championName}`,
    riotId,
    riotIdGameName: gameName,
    riotIdTagLine: tagLine,
    summonerName: gameName,
    championName,
    team,
    isBot: false,
    ...over,
  }
}
const LIVE = [
  live('Name0#EUW', 'Yuumi', 'CHAOS'),
  live('Name1#EUW', 'Katarina', 'CHAOS'),
  live('Foe One#EUW', 'Irelia', 'ORDER'),
  live('Foe Two#EUW', 'Ziggs', 'ORDER'),
  live('Bot Bard#', 'Bard', 'ORDER', { isBot: true }),
]
const CHAMPION_NAMES = {
  201: 'Irelia',
  202: 'Ziggs',
  203: 'Bard',
  310: 'Yuumi',
  311: 'Katarina',
  399: 'Stranger',
}

function setup(initial = {}) {
  let cs = {
    active: false,
    queueId: null,
    mayhem: false,
    championId: null,
    phase: null,
    players: [],
    ...initial,
  }
  let pg = { status: 'none', summary: null, seq: 0 }
  let client = { phase: 'None', summoner: { puuid: 'p0', gameName: 'Name0', tagLine: 'EUW' } }
  const csListeners = []
  const pgListeners = []
  const clientListeners = []
  const lcu = { get: vi.fn(async () => SESSION) }
  const liveApi = { get: vi.fn(async () => LIVE) }
  const findPlayer = vi.fn(async (riotId) => ({ puuid: `looked-up-${riotId}` }))
  const service = createMatchRosterService({
    champSelect: { get: () => cs, onChange: (fn) => (csListeners.push(fn), () => {}) },
    postGame: { get: () => pg, onChange: (fn) => (pgListeners.push(fn), () => {}) },
    clientState: { get: () => client, onChange: (fn) => (clientListeners.push(fn), () => {}) },
    lcu,
    live: liveApi,
    championNames: async () => CHAMPION_NAMES,
    championAliases: async () =>
      Object.entries(CHAMPION_NAMES).map(([id, alias]) => ({ id: Number(id), alias })),
    findPlayer,
    wait: async () => {},
  })
  return {
    service,
    lcu,
    liveApi,
    findPlayer,
    champSelect(next) {
      cs = { ...cs, ...next }
      for (const fn of csListeners) fn(cs)
    },
    postGame(next) {
      pg = { ...pg, ...next }
      for (const fn of pgListeners) fn(pg)
    },
    phase(next) {
      client = { ...client, phase: next }
      for (const fn of clientListeners) fn(client)
    },
  }
}

describe('the match roster', () => {
  it('is empty until a champion select, then follows it', () => {
    const t = setup()
    expect(t.service.get()).toMatchObject({ source: 'none', players: [] })
    t.champSelect(CS)
    expect(t.service.get()).toMatchObject({ source: 'champ-select', queueId: 2400 })
    expect(t.service.get().players.map((p) => [p.team, p.kind, p.isMe])).toEqual([
      ['mine', 'player', true],
      ['mine', 'player', false],
      ['theirs', 'hidden', false],
    ])
    // it is the shared shape, without the champion select's own cell numbers
    expect(t.service.get().players[0]).not.toHaveProperty('cellId')
  })

  it('stays after the champion select ends, through the game', () => {
    const t = setup()
    t.champSelect(CS)
    t.champSelect({ active: false, players: [] }) // the client leaves the champion select
    expect(t.service.get()).toMatchObject({ source: 'champ-select' })
    expect(t.service.get().players).toHaveLength(3)
  })

  it('is replaced by both teams of the finished game, keeping the queue', () => {
    const t = setup()
    t.champSelect(CS)
    t.champSelect({ active: false, players: [] })
    t.postGame({ status: 'ready', seq: 1, summary: SUMMARY() })
    expect(t.service.get()).toMatchObject({ source: 'after', queueId: 2400 })
    expect(t.service.get().players.map((p) => p.gameName)).toEqual(['Me', 'Foe'])
  })

  it('starts over at the next champion select', () => {
    const t = setup()
    t.postGame({ status: 'ready', seq: 1, summary: SUMMARY() })
    t.champSelect({ ...CS, queueId: 450, players: [csPlayer(0, 'mine', { isMe: true })] })
    expect(t.service.get()).toMatchObject({ source: 'champ-select', queueId: 450 })
    expect(t.service.get().players).toHaveLength(1)
  })

  it('works out the queue of a game seen only afterwards, and takes each game once', () => {
    const t = setup()
    t.postGame({ status: 'ready', seq: 1, summary: SUMMARY() })
    expect(t.service.get().queueId).toBe(2400) // from the mode
    t.postGame({ status: 'ready', seq: 1, summary: SUMMARY({ players: [] }) }) // same game again
    expect(t.service.get().players).toHaveLength(2)
    const record = setup()
    record.postGame({
      status: 'ready',
      seq: 1,
      summary: SUMMARY({ queueType: '3100', mode: 'CLASSIC' }),
    })
    expect(record.service.get().queueId).toBe(3100)
  })

  it('ignores a summary that is still loading or failed', () => {
    const t = setup()
    t.postGame({ status: 'loading', seq: 0, summary: null })
    t.postGame({ status: 'failed', seq: 0, summary: null })
    expect(t.service.get().source).toBe('none')
  })

  it('shows the game: your team as the champion select named it, the other team by champion only', async () => {
    const t = setup()
    t.liveApi.get.mockRejectedValue(new Error('404')) // the game API does not answer yet
    t.champSelect(CS)
    t.champSelect({ active: false, players: [] })
    t.phase('InProgress')
    await vi.waitFor(() => expect(t.service.get().source).toBe('game'))
    const { players } = t.service.get()
    // your team keeps its names and order, with the champions the game says
    expect(
      players.filter((p) => p.team === 'mine').map((p) => [p.gameName, p.championId, p.isMe]),
    ).toEqual([
      ['Name0', 310, true],
      ['Name1', 311, false],
      [null, 399, false],
    ])
    // the other team: champions, no names and no ids, a bot as a bot
    const theirs = players.filter((p) => p.team === 'theirs')
    expect(theirs.map((p) => [p.kind, p.championId])).toEqual([
      ['hidden', 201],
      ['hidden', 202],
      ['bot', 203],
    ])
    expect(theirs.every((p) => p.puuid === null && p.gameName === null)).toBe(true)
    expect(
      t.service.get().players.find((p) => p.gameName === null && p.team === 'mine'),
    ).toMatchObject({ kind: 'hidden', puuid: null })
  })

  it('reads the session once per game phase, and knows you when the app started mid-game', async () => {
    const t = setup()
    t.liveApi.get.mockRejectedValue(new Error('404'))
    t.phase('InProgress')
    await vi.waitFor(() => expect(t.service.get().source).toBe('game'))
    t.phase('InProgress')
    t.phase('InProgress')
    expect(t.lcu.get).toHaveBeenCalledTimes(1)
    // no champion select was seen: only you are named, from the client's own account
    const mine = t.service.get().players.filter((p) => p.team === 'mine')
    expect(mine.find((p) => p.isMe)).toMatchObject({
      gameName: 'Name0',
      puuid: 'p0',
      kind: 'player',
    })
    expect(mine.filter((p) => p.kind === 'hidden')).toHaveLength(2)
    expect(t.service.get().queueId).toBe(2400)
    t.phase('Reconnect') // a reconnect reads it again
    await vi.waitFor(() => expect(t.lcu.get).toHaveBeenCalledTimes(2))
  })

  it('leaves the roster alone when the session is not usable', async () => {
    const t = setup()
    t.champSelect(CS)
    t.champSelect({ active: false, players: [] })
    t.lcu.get.mockRejectedValue(new Error('404'))
    t.phase('InProgress')
    await new Promise((r) => setTimeout(r, 5))
    expect(t.service.get().source).toBe('champ-select')
  })
})

describe('parseGameTeams and gamePlayers', () => {
  it('finds your team by your id, and nothing without you in it', () => {
    expect(parseGameTeams(SESSION, 'p0')?.mine.map((p) => p.championId)).toEqual([311, 310, 399])
    expect(parseGameTeams(SESSION, 'foe1')?.mine).toHaveLength(3)
    expect(parseGameTeams(SESSION, 'nobody')).toBeNull()
    expect(parseGameTeams({}, 'p0')).toBeNull()
    expect(parseGameTeams(SESSION, '')).toBeNull()
  })

  it('keeps no ids of the other team', () => {
    const teams = parseGameTeams(SESSION, 'p0')
    expect(gamePlayers([], teams, null).filter((p) => p.team === 'theirs')).toEqual(
      expect.arrayContaining([expect.objectContaining({ puuid: null, kind: 'hidden' })]),
    )
  })
})

describe('naming the players the game names', () => {
  /** The named players of one team, as [champion, name] pairs. */
  const named = (roster, team) =>
    roster.players
      .filter((p) => p.team === team && p.kind === 'player')
      .map((p) => [p.championId, p.gameName])

  it('names the other team from the game’s own player list, by champion', async () => {
    const t = setup()
    t.champSelect(CS)
    t.champSelect({ active: false, players: [] })
    t.phase('InProgress')
    await vi.waitFor(() => expect(named(t.service.get(), 'theirs')).toHaveLength(2))
    expect(named(t.service.get(), 'theirs')).toEqual([
      [201, 'Foe One'],
      [202, 'Foe Two'],
    ])
    // looked up by the name the game shows, and the answer's id is what the page then uses
    expect(t.findPlayer).toHaveBeenCalledWith('Foe One#EUW')
    expect(t.service.get().players.find((p) => p.gameName === 'Foe One')).toMatchObject({
      puuid: 'looked-up-Foe One#EUW',
      tagLine: 'EUW',
    })
    // a bot stays a bot, and is never looked up; your own team is as the champion select had it
    expect(
      t.service
        .get()
        .players.filter((p) => p.team === 'theirs')
        .map((p) => p.kind),
    ).toEqual(['player', 'player', 'bot'])
    expect(t.findPlayer).not.toHaveBeenCalledWith(expect.stringContaining('Bot Bard'))
    expect(t.findPlayer).not.toHaveBeenCalledWith('Name0#EUW') // you: already known
  })

  it('finds the champion by its English key when its name repeats in the game’s language', async () => {
    const t = setup()
    // two champions share one name in this language (it happens), but their keys differ
    t.liveApi.get.mockResolvedValue([
      live('Foe One#EUW', 'Irelia', 'ORDER', { championName: 'Shared' }),
      live('Foe Two#EUW', 'Ziggs', 'ORDER', { championName: 'Shared' }),
    ])
    t.phase('InProgress')
    await vi.waitFor(() => expect(named(t.service.get(), 'theirs')).toHaveLength(2))
    expect(named(t.service.get(), 'theirs')).toEqual([
      [201, 'Foe One'],
      [202, 'Foe Two'],
    ])
  })

  it('leaves a player the game does not name (no tag, or just the champion’s name)', async () => {
    const t = setup()
    t.liveApi.get.mockResolvedValue([
      live('Foe One#EUW', 'Irelia', 'ORDER'),
      // a player hiding their name: the game shows the champion's name, no tag
      {
        riotId: 'Ziggs',
        riotIdGameName: 'Ziggs',
        riotIdTagLine: '',
        championName: 'Ziggs',
        team: 'ORDER',
      },
    ])
    t.phase('InProgress')
    await vi.waitFor(() => expect(named(t.service.get(), 'theirs')).toHaveLength(1))
    await new Promise((r) => setTimeout(r, 10))
    expect(t.service.get().players.find((p) => p.championId === 202)).toMatchObject({
      kind: 'hidden',
      puuid: null,
      gameName: null,
    })
    expect(t.findPlayer).toHaveBeenCalledTimes(1)
  })

  it('does not guess when two unnamed players have the same champion, or a lookup fails', async () => {
    const t = setup()
    t.findPlayer.mockImplementation(async (riotId) => {
      if (riotId.startsWith('Foe One')) throw new Error('unknown')
      return { puuid: 'p' }
    })
    t.phase('InProgress')
    await vi.waitFor(() => expect(named(t.service.get(), 'theirs')).toHaveLength(1))
    expect(named(t.service.get(), 'theirs')).toEqual([[202, 'Foe Two']]) // One failed
    // two unnamed with one champion: ambiguous
    const twins = setup()
    twins.lcu.get.mockResolvedValue({
      gameData: {
        queue: { id: 2400 },
        teamOne: [entry('a', 201), entry('b', 201)],
        teamTwo: [entry('p0', 310)],
      },
    })
    twins.phase('InProgress')
    await new Promise((r) => setTimeout(r, 20))
    expect(twins.service.get().players.filter((p) => p.kind === 'player')).toHaveLength(1) // you only
  })

  it('asks the game again until it answers, and stops when the game phase ends', async () => {
    const t = setup()
    let tries = 0
    t.liveApi.get.mockImplementation(async () => {
      if (++tries < 4) throw new Error('404')
      return LIVE
    })
    t.phase('InProgress')
    await vi.waitFor(() => expect(named(t.service.get(), 'theirs')).toHaveLength(2))
    expect(tries).toBe(4)

    // a game phase that ends before the game answers: nothing is named afterwards
    const gone = setup()
    gone.liveApi.get.mockImplementation(async () => {
      gone.phase('None')
      throw new Error('404')
    })
    gone.phase('InProgress')
    await new Promise((r) => setTimeout(r, 20))
    expect(gone.findPlayer).not.toHaveBeenCalled()
  })
})

describe('parseLivePlayers', () => {
  it('keeps only the players the game names with a consistent Riot ID', () => {
    const got = parseLivePlayers([
      live('A#1', 'Irelia', 'ORDER'),
      live('B#2', 'Ziggs', 'ORDER', { isBot: true }),
      live('C#3', 'Bard', 'CHAOS', { riotId: 'someone else#9' }), // does not agree with its parts
      { riotIdGameName: 'Udyr', riotIdTagLine: 'X', championName: 'Udyr', team: 'CHAOS' }, // the champion's name
      { riotIdGameName: 'NoTag', riotIdTagLine: '', championName: 'Zeri', team: 'CHAOS' },
      live('D#4', 'Yuumi', 'CHAOS'),
    ])
    expect(got.map((p) => p.gameName)).toEqual(['A', 'D'])
    expect(parseLivePlayers(null)).toEqual([])
    expect(parseLivePlayers({})).toEqual([])
  })
})

describe('keepKnownNames', () => {
  const p = (team, championId, kind, name = null) => ({
    team,
    kind,
    isMe: false,
    championId,
    position: null,
    puuid: name && `id-${name}`,
    gameName: name,
    tagLine: name && 'EUW',
  })
  it('keeps a name the game gave when the finished game hides that player', () => {
    const before = [p('theirs', 5, 'player', 'Foe'), p('theirs', 6, 'hidden')]
    const after = [p('theirs', 5, 'hidden'), p('theirs', 6, 'hidden')]
    const merged = keepKnownNames(before, after)
    expect(merged[0]).toMatchObject({ kind: 'player', gameName: 'Foe', puuid: 'id-Foe' })
    expect(merged[1]).toMatchObject({ kind: 'hidden', gameName: null })
  })
  it('does not guess when two players share a champion', () => {
    const before = [p('theirs', 5, 'player', 'A'), p('theirs', 5, 'hidden')]
    const after = [p('theirs', 5, 'hidden'), p('theirs', 5, 'hidden')]
    expect(keepKnownNames(before, after).every((x) => x.kind === 'hidden')).toBe(true)
  })
})

describe('inShownOrder', () => {
  const p = (team, championId, puuid = null) => ({ team, championId, puuid, kind: 'player' })
  it('keeps the order the page shows, and puts players it did not know last', () => {
    const before = [p('mine', 1, 'a'), p('mine', 2, 'b'), p('theirs', 7)]
    const after = [p('theirs', 7), p('mine', 3, 'c'), p('mine', 2, 'b'), p('mine', 1, 'a')]
    expect(inShownOrder(before, after).map((x) => x.championId)).toEqual([1, 2, 7, 3])
  })
})
