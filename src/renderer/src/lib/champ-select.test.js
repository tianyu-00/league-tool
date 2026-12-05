import { describe, expect, it } from 'vitest'
import { groupColourStart, lastGames, modeOf, modeRecord, togetherGroups } from './champ-select.js'

// A game from one player's history: who was on which side, and how it ended.
const game = (id, queueId, sides, { win = true, durationSec = 1500, ...extra } = {}) => ({
  matchId: `m${id}`,
  queueId,
  endedAt: 1_000_000 - id,
  durationSec,
  participants: Object.entries(sides).flatMap(([teamId, puuids]) =>
    puuids.map((puuid) => ({
      puuid,
      teamId: Number(teamId),
      win: Number(teamId) === 100 ? win : !win,
      championId: 1,
      kills: 3,
      deaths: 2,
      assists: 5,
      ...extra,
    })),
  ),
})

describe('modeRecord', () => {
  const games = [
    game(1, 2400, { 100: ['me', 'x'], 200: ['y'] }, { win: true }),
    game(2, 3270, { 100: ['me'], 200: ['y'] }, { win: false }), // a custom Mayhem: same mode
    game(3, 450, { 100: ['me'], 200: ['y'] }, { win: true }), // ARAM
    game(4, 2400, { 100: ['me'], 200: ['y'] }, { win: true, durationSec: 120 }), // a remake
  ]
  it('counts only the games of the same mode, without remakes', () => {
    expect(modeRecord(games, 'me', 2400)).toEqual({ games: 2, wins: 1 })
    expect(modeRecord(games, 'me', 450)).toEqual({ games: 1, wins: 1 })
    expect(modeRecord(games, 'me', 3100)).toEqual({ games: 0, wins: 0 }) // Rift: none played
    expect(modeRecord(games, 'me', null)).toBeNull()
  })
  it('treats the Rift queues, custom included, as one mode', () => {
    expect(modeOf(420)).toBe(modeOf(3100))
    expect(modeOf(450)).not.toBe(modeOf(420))
  })
})

describe('lastGames', () => {
  it('lists the newest games with the player’s own line', () => {
    const games = [1, 2, 3, 4].map((n) => game(n, 450, { 100: ['me'], 200: ['y'] }))
    const lines = lastGames(games, 'me')
    expect(lines.map((l) => l.matchId)).toEqual(['m1', 'm2', 'm3'])
    expect(lines[0]).toMatchObject({ win: true, kills: 3, deaths: 2, assists: 5, championId: 1 })
  })
})

describe('togetherGroups', () => {
  // a and b were on one team in two games, c in none of them with either.
  const withB = [
    game(1, 450, { 100: ['a', 'b', 'z'], 200: ['q'] }),
    game(2, 450, { 100: ['a', 'b'], 200: ['q'] }),
  ]
  const players = [
    { puuid: 'a', games: withB },
    { puuid: 'b', games: withB },
    { puuid: 'c', games: [game(3, 450, { 100: ['c'], 200: ['a'] })] }, // against them, not with
  ]
  it('groups players who shared a team often enough, and not those who met as opponents', () => {
    const groups = togetherGroups(players)
    expect(groups.get('a')).toEqual({
      group: 0,
      size: 2,
      together: 2,
      partners: [{ puuid: 'b', games: 2 }],
    })
    expect(groups.get('b')).toMatchObject({ group: 0, size: 2 })
    expect(groups.has('c')).toBe(false)
  })
  it('needs more than one game together', () => {
    const once = [game(1, 450, { 100: ['a', 'b'], 200: ['q'] })]
    expect(
      togetherGroups([
        { puuid: 'a', games: once },
        { puuid: 'b', games: once },
      ]).size,
    ).toBe(0)
  })
  it('uses the threshold it is given: the pair of two games is not enough for three', () => {
    // a and b were together in two games (withB above), a third game makes it three
    expect(togetherGroups(players, 3).size).toBe(0)
    const three = [...withB, game(9, 450, { 100: ['a', 'b'], 200: ['q'] })]
    const groups = togetherGroups(
      [
        { puuid: 'a', games: three },
        { puuid: 'b', games: three },
      ],
      3,
    )
    expect(groups.get('a')).toMatchObject({ size: 2, together: 3 })
    // the partner list follows the same threshold
    expect(togetherGroups(players, 2).get('a')?.partners).toEqual([{ puuid: 'b', games: 2 }])
  })

  it('chains a trio and numbers separate groups apart', () => {
    const ab = [
      game(1, 450, { 100: ['a', 'b'], 200: [] }),
      game(2, 450, { 100: ['a', 'b'], 200: [] }),
    ]
    const bc = [
      game(3, 450, { 100: ['b', 'c'], 200: [] }),
      game(4, 450, { 100: ['b', 'c'], 200: [] }),
    ]
    const de = [
      game(5, 450, { 100: ['d', 'e'], 200: [] }),
      game(6, 450, { 100: ['d', 'e'], 200: [] }),
    ]
    const groups = togetherGroups([
      { puuid: 'a', games: ab },
      { puuid: 'b', games: [...ab, ...bc] },
      { puuid: 'c', games: bc },
      { puuid: 'd', games: de },
      { puuid: 'e', games: de },
    ])
    expect(groups.get('a')?.size).toBe(3)
    expect(groups.get('a')?.group).toBe(groups.get('c')?.group)
    expect(groups.get('d')?.group).not.toBe(groups.get('a')?.group)
  })

  it('says who each player is linked to and how often, even when the group is a chain', () => {
    // me played 4 games with x and 2 with y; x and y never played together
    const withX = [1, 2, 3, 4].map((n) => game(n, 450, { 100: ['me', 'x'], 200: [] }))
    const withY = [5, 6].map((n) => game(n, 450, { 100: ['me', 'y'], 200: [] }))
    const groups = togetherGroups([
      { puuid: 'me', games: [...withX, ...withY] },
      { puuid: 'x', games: withX },
      { puuid: 'y', games: withY },
    ])
    expect(groups.get('me')).toMatchObject({
      size: 3,
      together: 4,
      partners: [
        { puuid: 'x', games: 4 },
        { puuid: 'y', games: 2 },
      ],
    })
    expect(groups.get('x')?.partners).toEqual([{ puuid: 'me', games: 4 }]) // not y
    expect(groups.get('y')?.partners).toEqual([{ puuid: 'me', games: 2 }])
    expect(groups.get('x')?.group).toBe(groups.get('y')?.group)
  })
})

describe('groupColourStart', () => {
  it('is the same for the same players, in any order, and always inside the palette', () => {
    const team = ['p1', 'p2', 'p3', 'p4', 'p5']
    expect(groupColourStart(team, 5)).toBe(groupColourStart([...team].reverse(), 5))
    for (const n of [1, 3, 5, 8]) {
      const start = groupColourStart(team, n)
      expect(Number.isInteger(start) && start >= 0 && start < n).toBe(true)
    }
  })

  it('differs between matches, so the colours are not always the same', () => {
    const starts = new Set()
    for (let match = 0; match < 40; match++) {
      starts.add(groupColourStart([`a${match}`, `b${match}`, `c${match}`], 5))
    }
    expect(starts.size).toBeGreaterThanOrEqual(4) // spread over the palette, not one colour
  })
})
