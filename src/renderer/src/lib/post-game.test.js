import { describe, expect, it } from 'vitest'
import { modeLabel, perMinute, shareOf } from './post-game.js'

describe('post-game helpers', () => {
  it('names the mode and marks custom games', () => {
    expect(modeLabel({ mode: 'KIWI', gameType: 'CUSTOM_GAME' })).toBe('Custom · ARAM: Mayhem')
    expect(modeLabel({ mode: 'ARAM', gameType: 'MATCHED_GAME' })).toBe('ARAM')
    expect(modeLabel({ mode: 'SOMETHING_NEW', gameType: '' })).toBe('Something new')
    expect(modeLabel({ mode: '', gameType: '' })).toBe('Game')
  })

  it('shares and rates never divide by zero', () => {
    expect(shareOf(30, 120)).toBe(25)
    expect(shareOf(5, 0)).toBeNull()
    expect(perMinute(120, 600)).toBe(12)
    expect(perMinute(5, 30)).toBeNull()
  })
})
