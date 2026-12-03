import { describe, expect, it } from 'vitest'
import { gameEnded, withNewGames } from './history-refresh.js'

describe('gameEnded', () => {
  it('is true when the client leaves the game, whichever way it goes on', () => {
    expect(gameEnded('InProgress', 'PreEndOfGame')).toBe(true)
    expect(gameEnded('InProgress', 'WaitingForStats')).toBe(true)
    expect(gameEnded('Reconnect', 'None')).toBe(true)
    expect(gameEnded('InProgress', null)).toBe(true)
  })
  it('is false otherwise, including a game that starts or a lobby change', () => {
    expect(gameEnded('InProgress', 'Reconnect')).toBe(false)
    expect(gameEnded('GameStart', 'InProgress')).toBe(false)
    expect(gameEnded('Lobby', 'ChampSelect')).toBe(false)
    expect(gameEnded('EndOfGame', 'Lobby')).toBe(false)
    expect(gameEnded(null, 'InProgress')).toBe(false)
  })
})

describe('withNewGames', () => {
  const g = (id) => ({ matchId: id })
  it('puts only the unseen games in front and keeps the loaded pages', () => {
    const result = withNewGames([g('b'), g('c'), g('z')], [g('a'), g('b'), g('c')])
    expect(result.games.map((x) => x.matchId)).toEqual(['a', 'b', 'c', 'z'])
    expect(result.added).toBe(1)
  })
  it('changes nothing when there is nothing new', () => {
    const current = [g('a'), g('b')]
    const result = withNewGames(current, [g('a'), g('b')])
    expect(result.games).toBe(current)
    expect(result.added).toBe(0)
  })
})
