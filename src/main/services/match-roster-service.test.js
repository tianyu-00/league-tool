import { describe, expect, it, vi } from 'vitest'
import { createMatchRosterService, gamePlayers, parseGameTeams } from './match-roster-service.js'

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
  const service = createMatchRosterService({
    champSelect: { get: () => cs, onChange: (fn) => (csListeners.push(fn), () => {}) },
    postGame: { get: () => pg, onChange: (fn) => (pgListeners.push(fn), () => {}) },
    clientState: { get: () => client, onChange: (fn) => (clientListeners.push(fn), () => {}) },
    lcu,
  })
  return {
    service,
    lcu,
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
