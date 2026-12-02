import { describe, expect, it } from 'vitest'
import { recordLabel } from './ranked.js'

const rank = (wins, losses) => ({
  tier: 'GOLD',
  division: 'II',
  leaguePoints: 0,
  wins,
  losses,
  placementsLeft: null,
})

describe('recordLabel', () => {
  it('shows wins, losses and win rate when losses are reported', () => {
    expect(recordLabel(rank(422, 414))).toBe('422W 414L · 50%')
  })

  it('shows only wins when the client reports 0 losses (other players below Master)', () => {
    expect(recordLabel(rank(25, 0))).toBe('25 wins')
    expect(recordLabel(rank(1, 0))).toBe('1 win')
  })

  it('shows nothing without games', () => {
    expect(recordLabel(rank(0, 0))).toBeNull()
  })
})
