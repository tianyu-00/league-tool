import { describe, expect, it, vi } from 'vitest'
import {
  createMatchRosterService,
  gamePlayers,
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
    gameId: 77,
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

  it('is not changed by the finished game when a match is already shown', () => {
    const t = setup()
    t.champSelect(CS)
    t.champSelect({ active: false, players: [] })
    const before = t.service.get()
    t.postGame({ status: 'ready', seq: 1, summary: SUMMARY() })
    expect(t.service.get()).toBe(before)
  })

  it('is filled by the finished game when there was no match', () => {
    const t = setup()
    t.postGame({ status: 'ready', seq: 1, summary: SUMMARY() })
    expect(t.service.get()).toMatchObject({ source: 'after' })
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

  it('follows each game once, and knows you when the app started mid-game', async () => {
    const t = setup()
    t.liveApi.get.mockRejectedValue(new Error('404'))
    t.phase('InProgress')
    await vi.waitFor(() => expect(t.service.get().source).toBe('game'))
    // no champion select was seen: only you are named, from the client's own account
    const mine = t.service.get().players.filter((p) => p.team === 'mine')
    expect(mine.find((p) => p.isMe)).toMatchObject({
      gameName: 'Name0',
      puuid: 'p0',
      kind: 'player',
    })
    expect(mine.filter((p) => p.kind === 'hidden')).toHaveLength(2)
    expect(t.service.get().queueId).toBe(2400)
    // The client goes through Reconnect as the game ends, even with a changed session: the page
    // stays as it is.
    const shown = t.service.get()
    t.lcu.get.mockResolvedValue({
      gameData: { ...SESSION.gameData, teamOne: [entry('foe1', 999)] },
    })
    t.phase('Reconnect')
    await new Promise((r) => setTimeout(r, 20))
    expect(t.service.get()).toBe(shown)
    // The next game (another id) is read again.
    t.lcu.get.mockResolvedValue({
      gameData: { ...SESSION.gameData, gameId: 78, teamOne: [entry('foe1', 999)] },
    })
    t.phase('None')
    t.phase('InProgress')
    await vi.waitFor(() =>
      expect(t.service.get().players.some((p) => p.championId === 999)).toBe(true),
    )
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

describe('reading the session again', () => {
  it('keeps the names the game gave the other team', () => {
    const session = {
      gameData: {
        teamOne: [{ puuid: 'me', championId: 1, summonerId: 1 }],
        teamTwo: [{ puuid: 'foe', championId: 3, summonerId: 1 }],
      },
    }
    const named = {
      team: 'theirs',
      kind: 'player',
      isMe: false,
      championId: 3,
      position: null,
      puuid: 'foe',
      gameName: 'Foe',
      tagLine: 'EUW',
    }
    const players = gamePlayers([named], parseGameTeams(session, 'me'), {
      puuid: 'me',
      gameName: 'Me',
      tagLine: 'X',
    })
    expect(players.find((p) => p.team === 'theirs')).toMatchObject({
      kind: 'player',
      gameName: 'Foe',
    })
  })
})

describe('players the session leaves off both teams', () => {
  const entry = (puuid, championId) => ({ puuid, championId, summonerId: 1 })
  const session = {
    gameData: {
      teamOne: [entry('me', 1), entry('mate', 2)],
      teamTwo: [entry('foe', 3)],
      playerChampionSelections: [
        { puuid: 'me', championId: 1 },
        { puuid: 'mate', championId: 2 },
        { puuid: 'mate2', championId: 4 },
        { puuid: 'foe', championId: 3 },
        { puuid: 'foe2', championId: 5 },
      ],
    },
  }
  it('lists their champions, without saying which team', () => {
    expect(parseGameTeams(session, 'me')?.others).toEqual([4, 5])
  })
  it('keeps a teammate the champion select named', () => {
    const teams = parseGameTeams(session, 'me')
    const mate2 = { team: 'mine', kind: 'player', isMe: false, championId: 4, puuid: 'mate2' }
    const players = gamePlayers([mate2], teams, { puuid: 'me', gameName: 'Me', tagLine: 'X' })
    expect(players.filter((p) => p.team === 'mine').map((p) => p.championId)).toContain(4)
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
    // it keeps asking a few more times (others may still be named), then stops
    await vi.waitFor(() => expect(tries).toBeGreaterThan(4))
    const settled = tries
    await new Promise((r) => setTimeout(r, 20))
    expect(tries).toBe(settled)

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

describe('a player the session leaves off a team', () => {
  it('is added on the side the game puts their champion on, and named', async () => {
    const t = setup()
    t.lcu.get.mockResolvedValue({
      gameData: {
        gameId: 5,
        teamOne: [entry('foe1', 201)],
        teamTwo: [entry('p0', 310)],
        playerChampionSelections: [
          { puuid: 'foe1', championId: 201 },
          { puuid: 'foe2', championId: 202 },
          { puuid: 'p0', championId: 310 },
          { puuid: 'p1', championId: 311 },
        ],
      },
    })
    t.phase('InProgress')
    await vi.waitFor(() => {
      const players = t.service.get().players
      expect(players.filter((p) => p.team === 'theirs' && p.kind === 'player')).toHaveLength(2)
      expect(players.filter((p) => p.team === 'mine')).toHaveLength(2)
    })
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
