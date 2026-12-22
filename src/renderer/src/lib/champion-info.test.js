import { describe, expect, it } from 'vitest'
import { follow, modeOfChampSelect, roleOfPlayer } from './champion-info.js'

describe('the champion select’s mode and role', () => {
  it('knows the mode of a champion select that has builds, and nothing otherwise', () => {
    expect(modeOfChampSelect({ active: true, queueId: 2400 })).toBe('mayhem')
    expect(modeOfChampSelect({ active: true, queueId: 450 })).toBe('aram')
    expect(modeOfChampSelect({ active: true, queueId: 420 })).toBe('rift')
    expect(modeOfChampSelect({ active: true, queueId: 900 })).toBe('urf')
    expect(modeOfChampSelect({ active: true, queueId: 1700 })).toBe('arena')
    expect(modeOfChampSelect({ active: true, queueId: 1090 })).toBeNull() // TFT
    expect(modeOfChampSelect({ active: false, queueId: 420 })).toBeNull()
  })

  it('takes the player’s own role from the players', () => {
    const players = [
      { isMe: false, position: 'top' },
      { isMe: true, position: 'utility' },
    ]
    expect(roleOfPlayer({ players })).toBe('support')
    expect(roleOfPlayer({ players: [{ isMe: true, position: '' }] })).toBeNull()
    expect(roleOfPlayer({ players: [] })).toBeNull()
  })
})

describe('follow', () => {
  it('takes what the champion select gives, and keeps it after it ends', () => {
    let state = { selected: 'mayhem', seen: null }
    state = follow(state, 'rift')
    expect(state).toEqual({ selected: 'rift', seen: 'rift' })
    state = follow(state, null) // the champion select ended
    expect(state).toEqual({ selected: 'rift', seen: null })
  })

  it('lets a choice by hand stick until the champion select changes it again', () => {
    const chosen = { selected: 'urf', seen: 'rift' } // chose URF by hand while it said Rift
    expect(follow(chosen, 'rift')).toBe(chosen) // unchanged: the choice sticks
    expect(follow(chosen, 'aram')).toEqual({ selected: 'aram', seen: 'aram' })
  })

  it('works for numbers too, and returns the same object when nothing changed', () => {
    const state = { selected: 26, seen: 26 }
    expect(follow(state, 26)).toBe(state)
    expect(follow(state, 89)).toEqual({ selected: 89, seen: 89 })
  })
})
