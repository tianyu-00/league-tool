import { describe, expect, it, vi } from 'vitest'
import { createAfterGameService } from './after-game-service.js'

const BALLOT = {
  gameId: 77,
  votePool: { votes: 1 },
  honoredPlayers: [],
  eligibleAllies: [
    { puuid: 'bot', summonerId: 1, botPlayer: true },
    { puuid: 'ally-a', summonerId: 2, botPlayer: false },
    { puuid: 'ally-b', summonerId: 3, botPlayer: false },
  ],
}

function setup(overrides = {}, { phase = 'Lobby', wait = async () => {} } = {}) {
  let current = { phase }
  let values = {
    autoHonor: false,
    autoHonorType: 'HEART',
    autoHonorDelay: 0,
    autoPlayAgain: false,
    autoPlayAgainDelay: 5,
    ...overrides,
  }
  const clientListeners = []
  const settingsListeners = []
  let ballot = async () => BALLOT
  const notes = []
  const lcu = {
    get: vi.fn(async () => ballot()),
    post: vi.fn(async () => ({})),
  }
  createAfterGameService({
    lcu,
    clientState: { get: () => current, onChange: (fn) => (clientListeners.push(fn), () => {}) },
    settings: { get: () => values, onChange: (fn) => (settingsListeners.push(fn), () => {}) },
    wait,
    random: () => 0.99, // keeps the order of the list
    log: vi.fn(),
    debug: (message, data) => notes.push([message, data]),
  })
  return {
    lcu,
    notes,
    ballot: (fn) => (ballot = fn),
    phase(next) {
      current = { phase: next }
      for (const fn of clientListeners) fn(current)
    },
    set(next) {
      values = { ...values, ...next }
      for (const fn of settingsListeners) fn({})
    },
  }
}

describe('the after-game steps, for the debug log', () => {
  it('records the ballot it saw and who it chose', async () => {
    const t = setup({ autoHonor: true })
    t.phase('PreEndOfGame')
    await vi.waitFor(() => expect(t.lcu.post).toHaveBeenCalledTimes(1))
    const open = t.notes.find(([message]) => message === 'Honor: the ballot is open')
    expect(open[1]).toMatchObject({ votes: 1, alreadyGiven: 0, teammates: 3, chosen: ['ally-a'] })
    expect(t.notes.map(([message]) => message)).toEqual([
      'Honor: looking for the ballot',
      'Honor: the ballot is open',
      'Honor: done',
    ])
  })

  it('says why it did not go back to the lobby', async () => {
    const t = setup({ autoPlayAgain: true, autoPlayAgainDelay: 0 })
    t.phase('EndOfGame')
    t.set({ autoPlayAgain: false }) // turned off during the wait
    await new Promise((r) => setTimeout(r, 10))
    expect(
      t.notes.some(([message]) => message.startsWith('Back to the lobby: not going back')),
    ).toBe(true)
    expect(t.lcu.post).not.toHaveBeenCalled()
  })
})

describe('honoring after the game', () => {
  it('honors one teammate who is a person, once, with the chosen honor', async () => {
    const t = setup({ autoHonor: true, autoHonorType: 'COOL' })
    t.phase('PreEndOfGame')
    await vi.waitFor(() => expect(t.lcu.post).toHaveBeenCalledTimes(1))
    expect(t.lcu.post).toHaveBeenCalledWith('/lol-honor/v1/honor', {
      recipientPuuid: 'ally-a',
      honorType: 'COOL',
    })
    t.phase('EndOfGame')
    await new Promise((r) => setTimeout(r, 10))
    expect(t.lcu.post).toHaveBeenCalledTimes(1)
  })

  it('waits the chosen delay once the ballot is there, then honors', async () => {
    let release
    const waits = []
    const t = setup(
      { autoHonor: true, autoHonorDelay: 3 },
      {
        wait: (ms) => {
          waits.push(ms)
          return ms === 3000 ? new Promise((r) => (release = r)) : Promise.resolve()
        },
      },
    )
    t.phase('PreEndOfGame')
    await new Promise((r) => setTimeout(r, 10))
    expect(waits).toEqual([3000])
    expect(t.lcu.post).not.toHaveBeenCalled()
    release()
    await vi.waitFor(() => expect(t.lcu.post).toHaveBeenCalledTimes(1))
  })

  it('gives every vote the client has, each to a different teammate', async () => {
    const t = setup({ autoHonor: true })
    t.ballot(async () => ({ ...BALLOT, votePool: { votes: 2 } }))
    t.phase('PreEndOfGame')
    await vi.waitFor(() => expect(t.lcu.post).toHaveBeenCalledTimes(2))
    expect(t.lcu.post.mock.calls.map((c) => c[1].recipientPuuid)).toEqual(['ally-a', 'ally-b'])
  })

  it('gives only the votes that are left, to teammates not honored yet', async () => {
    const t = setup({ autoHonor: true })
    t.ballot(async () => ({
      ...BALLOT,
      votePool: { votes: 2 },
      honoredPlayers: [{ recipientPuuid: 'ally-a', honorType: 'HEART' }],
    }))
    t.phase('PreEndOfGame')
    await vi.waitFor(() => expect(t.lcu.post).toHaveBeenCalledTimes(1))
    expect(t.lcu.post.mock.calls[0][1].recipientPuuid).toBe('ally-b')
  })

  it('waits for the ballot to fill, and does nothing when it is off or already answered', async () => {
    const off = setup()
    off.phase('PreEndOfGame')
    await new Promise((r) => setTimeout(r, 10))
    expect(off.lcu.get).not.toHaveBeenCalled()

    const answered = setup({ autoHonor: true })
    answered.ballot(async () => ({ ...BALLOT, honoredPlayers: [{ puuid: 'x' }] }))
    answered.phase('PreEndOfGame')
    await new Promise((r) => setTimeout(r, 10))
    expect(answered.lcu.post).not.toHaveBeenCalled()

    const late = setup({ autoHonor: true })
    let calls = 0
    late.ballot(async () => (++calls < 3 ? { ...BALLOT, gameId: 0, eligibleAllies: [] } : BALLOT))
    late.phase('WaitingForStats')
    await vi.waitFor(() => expect(late.lcu.post).toHaveBeenCalledTimes(1))
  })
})

describe('honor before the lobby', () => {
  it('waits for the honor vote before going back', async () => {
    const t = setup(
      { autoHonor: true, autoPlayAgain: true, autoPlayAgainDelay: 0 },
      { wait: (ms) => new Promise((r) => setTimeout(r, ms ? 2 : 0)) },
    )
    let ready = false
    t.ballot(async () => (ready ? BALLOT : { ...BALLOT, gameId: 0, eligibleAllies: [] }))
    t.phase('EndOfGame')
    await new Promise((r) => setTimeout(r, 20))
    expect(t.lcu.post).not.toHaveBeenCalled() // still waiting for the ballot
    ready = true
    await vi.waitFor(() => expect(t.lcu.post).toHaveBeenCalledTimes(2))
    expect(t.lcu.post.mock.calls.map((c) => c[0])).toEqual([
      '/lol-honor/v1/honor',
      '/lol-lobby/v2/play-again',
    ])
  })
})

describe('going back to the lobby after the game', () => {
  it('waits the delay on the stats screen, then plays again once', async () => {
    let release
    const waits = []
    const t = setup(
      { autoPlayAgain: true, autoPlayAgainDelay: 5 },
      {
        wait: (ms) => {
          waits.push(ms)
          return new Promise((r) => (release = r))
        },
      },
    )
    t.phase('EndOfGame')
    await new Promise((r) => setTimeout(r, 10))
    expect(waits).toEqual([5000])
    expect(t.lcu.post).not.toHaveBeenCalled()
    release()
    await vi.waitFor(() => expect(t.lcu.post).toHaveBeenCalledWith('/lol-lobby/v2/play-again'))
    t.phase('EndOfGame')
    await new Promise((r) => setTimeout(r, 10))
    expect(t.lcu.post).toHaveBeenCalledTimes(1)
  })

  it('also goes back from PreEndOfGame, when the client never reaches EndOfGame', async () => {
    const t = setup({ autoPlayAgain: true, autoPlayAgainDelay: 0 })
    t.phase('PreEndOfGame')
    await vi.waitFor(() => expect(t.lcu.post).toHaveBeenCalledWith('/lol-lobby/v2/play-again'))
    t.phase('EndOfGame') // the same game: not again
    await new Promise((r) => setTimeout(r, 10))
    expect(t.lcu.post).toHaveBeenCalledTimes(1)
  })

  it('does not play again if the player left the stats screen or turned it off meanwhile', async () => {
    let release
    const t = setup({ autoPlayAgain: true }, { wait: () => new Promise((r) => (release = r)) })
    t.phase('EndOfGame')
    t.phase('Lobby')
    release()
    await new Promise((r) => setTimeout(r, 10))
    expect(t.lcu.post).not.toHaveBeenCalled()
  })
})
