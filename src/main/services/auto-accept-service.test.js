import { describe, expect, it, vi } from 'vitest'
import { LcuError } from '../lcu/client.js'
import { createAutoAcceptService } from './auto-accept-service.js'

const notQueued = () =>
  new LcuError('404', { code: 'HTTP', path: '/lol-matchmaking/v1/ready-check', status: 404 })
const OPEN = { state: 'InProgress', playerResponse: 'None', timer: 8 }
const ACCEPT = '/lol-matchmaking/v1/ready-check/accept'

function setup({ on = true, phase = 'Lobby', delay = 0, wait = async () => {} } = {}) {
  let current = { phase }
  let enabled = on
  const clientListeners = []
  const settingsListeners = []
  let reply = async () => OPEN
  const notes = []
  const lcu = {
    get: vi.fn(async () => reply()),
    post: vi.fn(async () => ({})),
  }
  createAutoAcceptService({
    lcu,
    clientState: { get: () => current, onChange: (fn) => (clientListeners.push(fn), () => {}) },
    settings: {
      get: () => ({ autoAcceptMatch: enabled, autoAcceptDelay: delay }),
      onChange: (fn) => (settingsListeners.push(fn), () => {}),
    },
    wait,
    log: vi.fn(),
    debug: (message) => notes.push(message),
  })
  return {
    lcu,
    notes,
    reply: (fn) => (reply = fn),
    phase(next) {
      current = { phase: next }
      for (const fn of clientListeners) fn(current)
    },
    setting(next) {
      enabled = next
      for (const fn of settingsListeners) fn({})
    },
  }
}

describe('the auto accept, for the debug log', () => {
  it('says why it did or did not act', async () => {
    const off = setup({ on: false })
    off.phase('ReadyCheck')
    off.phase('ReadyCheck') // the same ready check: said once
    expect(off.notes).toEqual(['Ready check seen, but "Accept the match" is off: not accepting'])

    const on = setup({ delay: 2 })
    on.phase('ReadyCheck')
    await vi.waitFor(() => expect(on.lcu.post).toHaveBeenCalledTimes(1))
    expect(on.notes).toEqual(['Ready check: will accept', 'Ready check: accepted the match'])
  })
})

describe('the auto accept', () => {
  it('waits the chosen delay before accepting', async () => {
    let release
    const waits = []
    const t = setup({
      delay: 3,
      wait: (ms) => {
        waits.push(ms)
        return ms === 3000 ? new Promise((r) => (release = r)) : Promise.resolve()
      },
    })
    t.phase('ReadyCheck')
    await new Promise((r) => setTimeout(r, 10))
    expect(waits).toEqual([3000])
    expect(t.lcu.post).not.toHaveBeenCalled()
    release()
    await vi.waitFor(() => expect(t.lcu.post).toHaveBeenCalledTimes(1))
  })

  it('accepts a match that was found, once, after waiting for the check to exist', async () => {
    const t = setup()
    let calls = 0
    t.reply(async () => {
      if (++calls < 3) throw notQueued() // the check is not there for a moment
      return OPEN
    })
    t.phase('ReadyCheck')
    await vi.waitFor(() => expect(t.lcu.post).toHaveBeenCalledTimes(1))
    expect(t.lcu.post).toHaveBeenCalledWith(ACCEPT)
    // more changes during the same check do not accept again
    t.phase('ReadyCheck')
    t.setting(true)
    await new Promise((r) => setTimeout(r, 10))
    expect(t.lcu.post).toHaveBeenCalledTimes(1)
  })

  it('does nothing when it is off, and accepts when it is turned on during the check', async () => {
    const t = setup({ on: false })
    t.phase('ReadyCheck')
    await new Promise((r) => setTimeout(r, 10))
    expect(t.lcu.get).not.toHaveBeenCalled()
    expect(t.lcu.post).not.toHaveBeenCalled()
    t.setting(true)
    await vi.waitFor(() => expect(t.lcu.post).toHaveBeenCalledTimes(1))
  })

  it('does not touch anything outside a ready check', async () => {
    const t = setup()
    for (const phase of ['Lobby', 'Matchmaking', 'ChampSelect', 'InProgress', 'EndOfGame']) {
      t.phase(phase)
    }
    await new Promise((r) => setTimeout(r, 10))
    expect(t.lcu.get).not.toHaveBeenCalled()
    expect(t.lcu.post).not.toHaveBeenCalled()
  })

  it('leaves a check the player already answered, or one that is not open', async () => {
    const answered = setup()
    answered.reply(async () => ({ state: 'InProgress', playerResponse: 'Declined' }))
    answered.phase('ReadyCheck')
    await new Promise((r) => setTimeout(r, 10))
    expect(answered.lcu.post).not.toHaveBeenCalled()

    const closed = setup()
    let polls = 0
    closed.reply(async () => {
      polls++
      return { state: 'StrangerNotReady', playerResponse: 'None' }
    })
    closed.phase('ReadyCheck')
    await vi.waitFor(() => expect(polls).toBeGreaterThan(3))
    closed.phase('ChampSelect') // the check is over: the polling stops
    expect(closed.lcu.post).not.toHaveBeenCalled()
  })

  it('accepts the next match as well, and stops when the check ends', async () => {
    const t = setup()
    t.phase('ReadyCheck')
    await vi.waitFor(() => expect(t.lcu.post).toHaveBeenCalledTimes(1))
    t.phase('Matchmaking') // someone declined: back in the queue
    t.phase('ReadyCheck') // the next match
    await vi.waitFor(() => expect(t.lcu.post).toHaveBeenCalledTimes(2))
  })

  it('tries again when the accept itself fails', async () => {
    const t = setup()
    t.lcu.post.mockRejectedValueOnce(new Error('busy'))
    t.phase('ReadyCheck')
    await vi.waitFor(() => expect(t.lcu.post).toHaveBeenCalledTimes(2))
  })
})
