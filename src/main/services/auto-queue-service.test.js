import { describe, expect, it, vi } from 'vitest'
import { createAutoQueueService } from './auto-queue-service.js'

const LEADER = {
  localMember: { isLeader: true, allowedStartActivity: true },
  canStartActivity: true,
}
const SEARCH = '/lol-lobby/v2/lobby/matchmaking/search'

function setup(initial = {}, { phase = 'InProgress', lobby = LEADER } = {}) {
  let current = { phase }
  let values = { autoStartMatch: true, autoStartDelay: 0, autoStartLimit: 2, ...initial }
  const clientListeners = []
  const settingsListeners = []
  let reply = lobby
  const lcu = { get: vi.fn(async () => reply), post: vi.fn(async () => ({})) }
  const log = vi.fn()
  createAutoQueueService({
    lcu,
    clientState: { get: () => current, onChange: (fn) => (clientListeners.push(fn), () => {}) },
    settings: { get: () => values, onChange: (fn) => (settingsListeners.push(fn), () => {}) },
    wait: async () => {},
    log,
  })
  const settle = () => new Promise((r) => setTimeout(r, 10))
  return {
    lcu,
    log,
    settle,
    lobby: (next) => (reply = next),
    phase(next) {
      current = { phase: next }
      for (const fn of clientListeners) fn(current)
    },
    set(next) {
      values = { ...values, ...next }
      for (const fn of settingsListeners) fn({})
    },
    /** A whole game: the lobby after it. */
    async afterGame() {
      this.phase('PreEndOfGame')
      this.phase('Lobby')
      await settle()
    },
  }
}

describe('starting the next match', () => {
  it('starts the queue once in the lobby after a game, as the leader', async () => {
    const t = setup()
    await t.afterGame()
    expect(t.lcu.post).toHaveBeenCalledTimes(1)
    expect(t.lcu.post).toHaveBeenCalledWith(SEARCH)
    t.phase('Lobby') // the same lobby: not again
    await t.settle()
    expect(t.lcu.post).toHaveBeenCalledTimes(1)
  })

  it('never starts in a lobby the player opened, or when it is off', async () => {
    const t = setup({}, { phase: 'None' })
    t.phase('Lobby') // not after a game
    await t.settle()
    expect(t.lcu.post).not.toHaveBeenCalled()
    const off = setup({ autoStartMatch: false })
    await off.afterGame()
    expect(off.lcu.post).not.toHaveBeenCalled()
  })

  it('does nothing when the player is not the leader or the client cannot start', async () => {
    const member = setup(
      {},
      {
        lobby: {
          localMember: { isLeader: false, allowedStartActivity: false },
          canStartActivity: true,
        },
      },
    )
    await member.afterGame()
    expect(member.lcu.post).not.toHaveBeenCalled()
    const blocked = setup(
      {},
      {
        lobby: {
          localMember: { isLeader: true, allowedStartActivity: true },
          canStartActivity: false,
        },
      },
    )
    await blocked.afterGame()
    expect(blocked.lcu.post).not.toHaveBeenCalled()
    expect(blocked.log).toHaveBeenCalled()
  })

  it('stops after the games in a row it was allowed, and starts over when switched on again', async () => {
    const t = setup({ autoStartLimit: 2 })
    await t.afterGame()
    t.phase('Matchmaking')
    t.phase('InProgress')
    await t.afterGame()
    expect(t.lcu.post).toHaveBeenCalledTimes(2)
    t.phase('InProgress')
    await t.afterGame() // the third: over the limit
    expect(t.lcu.post).toHaveBeenCalledTimes(2)
    t.set({ autoStartMatch: false })
    t.set({ autoStartMatch: true })
    t.phase('InProgress')
    await t.afterGame()
    expect(t.lcu.post).toHaveBeenCalledTimes(3)
  })

  it('does not start if the player leaves the lobby during the delay', async () => {
    let release
    const calls = []
    let current = { phase: 'PreEndOfGame' }
    const listeners = []
    const lcu = { get: vi.fn(async () => LEADER), post: vi.fn(async () => ({})) }
    createAutoQueueService({
      lcu,
      clientState: { get: () => current, onChange: (fn) => (listeners.push(fn), () => {}) },
      settings: {
        get: () => ({ autoStartMatch: true, autoStartDelay: 5, autoStartLimit: 3 }),
        onChange: () => () => {},
      },
      wait: (ms) => (calls.push(ms), new Promise((r) => (release = r))),
      log: vi.fn(),
    })
    current = { phase: 'Lobby' }
    for (const fn of listeners) fn(current)
    await new Promise((r) => setTimeout(r, 10))
    expect(calls).toEqual([5000])
    current = { phase: 'None' } // closed the lobby
    for (const fn of listeners) fn(current)
    release()
    await new Promise((r) => setTimeout(r, 10))
    expect(lcu.post).not.toHaveBeenCalled()
  })
})
