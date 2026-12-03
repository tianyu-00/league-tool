import { describe, expect, it, vi } from 'vitest'
import { createPostGameService, parsePostGame } from './post-game-service.js'

// Shaped like a real end-of-game block (a custom ARAM: Mayhem game, see docs/lcu.md), with the
// names removed and two players on the team.
const stats = (over = {}) => ({
  kills: 0,
  deaths: 2,
  assists: 0,
  champLevel: 13,
  totalMinionsKilled: 89,
  neutralMinionsKilled: 3,
  goldEarned: 8144,
  totalDamageDealtToChampions: 0,
  totalDamageTaken: 4287,
  totalHeal: 576,
  visionScore: 0,
  turretTakedowns: 4,
  largestMultiKill: 0,
  playerAugment1: 1077,
  playerAugment2: 1038,
  playerAugment3: 1328,
  playerAugment4: 0,
  playerAugment5: 0,
  playerAugment6: 0,
  // the client also repeats every number under an older upper-case name
  ASSISTS: 0,
  ...over,
})
const me = {
  puuid: 'me',
  championId: 22,
  level: 13,
  items: [3006, 3032, 3085, 1036, 0, 0, 220013],
  spell1Id: 4,
  spell2Id: 7,
  stats: stats(),
}
const mate = {
  puuid: 'mate',
  championId: 99,
  level: 12,
  items: [],
  spell1Id: 4,
  spell2Id: 14,
  stats: stats({ kills: 5, totalDamageDealtToChampions: 30000, goldEarned: 7000 }),
}
const BLOCK = {
  gameId: 8064857825,
  gameMode: 'KIWI',
  queueType: 'KIWI',
  gameType: 'CUSTOM_GAME',
  gameLength: 497,
  endOfGameTimestamp: 1796333197984,
  gameEndedInEarlySurrender: false,
  localPlayer: me,
  teams: [
    { teamId: 100, isWinningTeam: true, players: [{ ...me, isLocalPlayer: true }, mate] },
    { teamId: 200, isWinningTeam: false, players: [{ ...mate, puuid: 'foe' }] },
  ],
}

describe('parsePostGame', () => {
  it('reads the player, the result and the team totals', () => {
    const summary = parsePostGame(BLOCK)
    expect(summary).toMatchObject({
      gameId: 8064857825,
      mayhem: true,
      durationSec: 497,
      win: true,
      remake: false,
      team: { kills: 5, damage: 30000, gold: 15144 },
      me: {
        championId: 22,
        deaths: 2,
        cs: 92, // minions and monsters together
        items: [3006, 3032, 3085, 1036, 220013], // empty slots dropped
        spells: [4, 7],
        augments: [1077, 1038, 1328], // empty augment slots dropped
      },
    })
  })

  it('reports a loss from the team the player is on, not the first team', () => {
    const swapped = {
      ...BLOCK,
      teams: [BLOCK.teams[1], { ...BLOCK.teams[0], isWinningTeam: false }],
    }
    expect(parsePostGame(swapped)?.win).toBe(false)
    const won = { ...BLOCK, teams: [BLOCK.teams[1], BLOCK.teams[0]] }
    expect(parsePostGame(won)?.win).toBe(true)
  })

  it('is not Mayhem in another mode, and copes with missing stats', () => {
    const odd = { ...BLOCK, gameMode: 'ARAM', localPlayer: { ...me, stats: 'nope' } }
    const summary = parsePostGame(odd)
    expect(summary?.mayhem).toBe(false)
    expect(summary?.me).toMatchObject({ kills: 0, cs: 0, augments: [] })
  })

  it('refuses something that is not a finished game', () => {
    expect(parsePostGame({})).toBeNull()
    expect(parsePostGame(null)).toBeNull()
    expect(parsePostGame({ errorCode: 'RPC_ERROR', httpStatus: 404 })).toBeNull()
  })
})

const eogCalls = (t) =>
  t.lcu.get.mock.calls.filter(([uri]) => uri === '/lol-end-of-game/v1/eog-stats-block').length

describe('the post-game service', () => {
  function setup(phase = 'InProgress', wait = async () => {}) {
    let current = { phase }
    const listeners = []
    // The end-of-game numbers; the timeline calls get nothing usable unless a test says so.
    const lcu = {
      get: vi.fn(async (uri) => {
        if (uri.startsWith('/lol-end-of-game')) return BLOCK
        throw new Error('404')
      }),
    }
    const service = createPostGameService({
      lcu,
      clientState: {
        get: () => current,
        onChange: (fn) => (listeners.push(fn), () => {}),
      },
      wait,
      log: vi.fn(),
    })
    return {
      service,
      lcu,
      phase(next) {
        current = { phase: next }
        for (const fn of listeners) fn(current)
      },
    }
  }

  it('does nothing during the game and takes the numbers when it ends', async () => {
    const t = setup()
    expect(t.service.get()).toMatchObject({ status: 'none', seq: 0 })
    expect(t.lcu.get).not.toHaveBeenCalled()
    t.phase('EndOfGame')
    await vi.waitFor(() => expect(t.service.get().status).toBe('ready'))
    expect(t.service.get()).toMatchObject({ seq: 1, summary: { gameId: 8064857825 } })
    expect(t.lcu.get).toHaveBeenCalledWith('/lol-end-of-game/v1/eog-stats-block')
  })

  it('asks again while the client has not got the numbers yet', async () => {
    const t = setup()
    let calls = 0
    t.lcu.get.mockImplementation(async (uri) => {
      if (!uri.startsWith('/lol-end-of-game')) throw new Error('404')
      if (++calls === 1) throw new Error('404')
      return calls === 2 ? { httpStatus: 404 } : BLOCK
    })
    t.phase('EndOfGame')
    await vi.waitFor(() => expect(t.service.get().status).toBe('ready'))
    expect(eogCalls(t)).toBe(3)
  })

  it('counts a game once however many times the phase changes, and the next one again', async () => {
    const t = setup()
    t.phase('PreEndOfGame')
    t.phase('EndOfGame')
    await vi.waitFor(() => expect(t.service.get().status).toBe('ready'))
    t.phase('EndOfGame') // another client state change in the same phase
    await new Promise((r) => setTimeout(r, 5))
    expect(eogCalls(t)).toBe(1)
    expect(t.service.get().seq).toBe(1)

    // the summary is kept in the lobby, and the next game replaces it
    t.phase('Lobby')
    expect(t.service.get().summary?.gameId).toBe(8064857825)
    t.lcu.get.mockImplementation(async (uri) => {
      if (uri.startsWith('/lol-end-of-game')) return { ...BLOCK, gameId: 5 }
      throw new Error('404')
    })
    t.phase('EndOfGame')
    await vi.waitFor(() => expect(t.service.get().seq).toBe(2))
    expect(t.service.get().summary?.gameId).toBe(5)
  })

  it('gives up with "failed" when the numbers never come, keeping an earlier summary', async () => {
    const t = setup()
    t.lcu.get.mockResolvedValue({ httpStatus: 404 })
    t.phase('EndOfGame')
    await vi.waitFor(() => expect(t.service.get().status).toBe('failed'))
    expect(t.service.get().summary).toBeNull()
  })

  let timelineReady = false
  it('adds the charts a moment later, and a missing timeline only leaves them out', async () => {
    // the timeline shows up after the first wait
    const t = setup('InProgress', async () => {
      timelineReady = true
    })
    const timeline = {
      frames: [
        { timestamp: 0, events: [], participantFrames: { 1: { totalGold: 500 } } },
        { timestamp: 60000, events: [], participantFrames: { 1: { totalGold: 900 } } },
      ],
    }
    const game = {
      participants: [{ participantId: 1, teamId: 100 }],
      participantIdentities: [{ participantId: 1, player: { puuid: 'me' } }],
    }
    t.lcu.get.mockImplementation(async (uri) => {
      if (uri.startsWith('/lol-end-of-game')) return BLOCK
      if (!timelineReady) throw new Error('404')
      return uri.includes('game-timelines') ? timeline : game
    })
    t.phase('EndOfGame')
    await vi.waitFor(() => expect(t.service.get().status).toBe('ready'))
    await vi.waitFor(() => expect(t.service.get().summary.timeline).not.toBeNull())
    expect(t.service.get().summary.timeline.metrics.gold.me).toEqual([500, 900])
    expect(t.lcu.get).toHaveBeenCalledWith('/lol-match-history/v1/game-timelines/8064857825')
  })

  it('keeps asking through WaitingForStats and PreEndOfGame until the numbers come at EndOfGame', async () => {
    // A real game: the block only exists at EndOfGame, long after the first phases began (once
    // the app gave up after 20 tries and stayed "failed").
    let available = false
    let t
    let waits = 0
    t = setup('InProgress', async () => {
      waits++
      if (waits === 40) t.phase('PreEndOfGame')
      if (waits === 60) {
        t.phase('EndOfGame')
        available = true
      }
    })
    t.lcu.get.mockImplementation(async (uri) => {
      if (uri.startsWith('/lol-end-of-game') && available) return BLOCK
      throw new Error('404')
    })
    t.phase('WaitingForStats')
    await vi.waitFor(() => expect(t.service.get().status).toBe('ready'))
    expect(waits).toBeGreaterThan(40)
  })

  it('tries again at a later phase when the first loop ended without numbers', async () => {
    const t = setup('InProgress')
    let available = false
    t.lcu.get.mockImplementation(async (uri) => {
      if (uri.startsWith('/lol-end-of-game') && available) return BLOCK
      throw new Error('404')
    })
    t.phase('WaitingForStats')
    await vi.waitFor(() => expect(t.service.get().status).toBe('failed'))
    available = true
    t.phase('EndOfGame')
    await vi.waitFor(() => expect(t.service.get().status).toBe('ready'))
  })
})
