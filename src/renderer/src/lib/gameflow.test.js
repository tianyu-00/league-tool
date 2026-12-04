import { describe, expect, it } from 'vitest'
import { gameStarted } from './gameflow.js'

describe('gameStarted', () => {
  it('is true when the client goes into the game from the champion select or the loading screen', () => {
    expect(gameStarted('ChampSelect', 'InProgress')).toBe(true)
    expect(gameStarted('GameStart', 'InProgress')).toBe(true)
    expect(gameStarted('None', 'InProgress')).toBe(true)
  })

  it('is false for a reconnect, a game already running, or the first value after the app opened', () => {
    expect(gameStarted('Reconnect', 'InProgress')).toBe(false)
    expect(gameStarted('InProgress', 'InProgress')).toBe(false)
    expect(gameStarted(null, 'InProgress')).toBe(false)
  })

  it('is false for every other change, including the champion select starting', () => {
    expect(gameStarted('Lobby', 'ChampSelect')).toBe(false)
    expect(gameStarted('ChampSelect', 'GameStart')).toBe(false)
    expect(gameStarted('InProgress', 'PreEndOfGame')).toBe(false)
    expect(gameStarted('InProgress', 'Reconnect')).toBe(false)
  })
})
