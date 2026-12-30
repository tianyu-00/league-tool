import { describe, expect, it } from 'vitest'
import { itemSignature, parseSnapshot } from './snapshot.js'

const player = (championName, team, riotId, itemIDs = [], extra = {}) => ({
  championName,
  team,
  riotId,
  summonerName: riotId,
  level: 9,
  isDead: false,
  scores: { kills: 1, deaths: 2, assists: 3 },
  items: itemIDs.map((itemID) => ({ itemID, consumable: false })),
  ...extra,
})

const GAME = {
  activePlayer: {
    currentGold: 532.78,
    riotId: 'Me#EUW',
    summonerName: 'Me',
    championStats: { armor: 80.123, magicResist: 40, somethingElse: 5, abilityPower: 'x' },
  },
  allPlayers: [
    player('Alistar', 'ORDER', 'Me#EUW', [3084, 3075]),
    player('Zed', 'CHAOS', 'Foe#1', [3142, 2003], {
      items: [
        { itemID: 3142, consumable: false },
        { itemID: 2003, consumable: true },
      ],
    }),
  ],
  gameData: { gameMode: 'KIWI', gameTime: 123.4 },
}

describe('parseSnapshot', () => {
  it('finds the player among everyone and tells the sides apart', () => {
    const snapshot = parseSnapshot(GAME)
    expect(snapshot).toMatchObject({ mode: 'KIWI', gold: 533, time: 123.4 })
    expect(snapshot?.players.map((p) => [p.champion, p.side, p.isMe])).toEqual([
      ['Alistar', 'mine', true],
      ['Zed', 'enemy', false],
    ])
  })

  it('leaves consumables out and keeps only the stats it knows, as numbers', () => {
    const snapshot = parseSnapshot(GAME)
    expect(snapshot?.players[1].items).toEqual([3142])
    expect(snapshot?.stats).toEqual({ armor: 80.12, magicResist: 40 })
  })

  it('is null for anything that is not a running game', () => {
    expect(parseSnapshot(null)).toBeNull()
    expect(parseSnapshot({ activePlayer: {}, allPlayers: [] })).toBeNull()
    // the player is not in the list: nothing to say about their team
    expect(parseSnapshot({ ...GAME, allPlayers: [player('Zed', 'CHAOS', 'Foe#1')] })).toBeNull()
  })
})

describe('itemSignature', () => {
  it('changes when someone buys, not when gold or the clock change', () => {
    const before = itemSignature(parseSnapshot(GAME))
    const later = parseSnapshot({
      ...GAME,
      activePlayer: { ...GAME.activePlayer, currentGold: 9000 },
      gameData: { gameMode: 'KIWI', gameTime: 999 },
    })
    expect(itemSignature(later)).toBe(before)
    const bought = parseSnapshot({
      ...GAME,
      allPlayers: [GAME.allPlayers[0], player('Zed', 'CHAOS', 'Foe#1', [3142, 3157])],
    })
    expect(itemSignature(bought)).not.toBe(before)
  })
})
