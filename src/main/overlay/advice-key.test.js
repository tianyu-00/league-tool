import { describe, expect, it, vi } from 'vitest'
import { createAdviceKey } from './advice-key.js'

function setup({ key = 'Tab', mode = 'hold', atStart = false } = {}) {
  let active = false
  let current = key
  const adviceListeners = []
  const settingsListeners = []
  const callbacks = []
  const stops = []
  const watcher = {
    start: vi.fn((codes, onChange) => {
      callbacks.push(onChange)
      const stop = vi.fn()
      stops.push(stop)
      return stop
    }),
  }
  const advice = {
    get: () => ({ active }),
    onChange: (fn) => (adviceListeners.push(fn), () => {}),
    setHeld: vi.fn(),
  }
  const log = vi.fn()
  createAdviceKey({
    watcher,
    advice,
    settings: {
      get: () => ({ adviceKey: current, adviceMode: mode, adviceAtStart: atStart }),
      onChange: (fn) => (settingsListeners.push(fn), () => {}),
    },
    log,
  })
  return {
    watcher,
    advice,
    log,
    callbacks,
    stops,
    setActive(next) {
      active = next
      for (const fn of adviceListeners) fn()
    },
    setKey(next) {
      current = next
      for (const fn of settingsListeners) fn()
    },
  }
}

describe('the item advice key', () => {
  it('watches the key only while the advice is working, and passes on holds and releases', () => {
    const t = setup()
    expect(t.watcher.start).not.toHaveBeenCalled()
    t.setActive(true)
    expect(t.watcher.start).toHaveBeenCalledWith([0x09], expect.any(Function))
    t.callbacks[0](true)
    expect(t.advice.setHeld).toHaveBeenLastCalledWith(true)
    t.callbacks[0](false)
    expect(t.advice.setHeld).toHaveBeenLastCalledWith(false)
    t.setActive(false)
    expect(t.stops[0]).toHaveBeenCalled()
  })

  it('moves to a new key when the setting changes', () => {
    const t = setup()
    t.setActive(true)
    t.setKey('Alt+I')
    expect(t.stops[0]).toHaveBeenCalled()
    expect(t.watcher.start).toHaveBeenLastCalledWith([0x12, 0x49], expect.any(Function))
  })

  it('in press mode, each press shows or hides it and letting go changes nothing', () => {
    const t = setup({ mode: 'press' })
    t.setActive(true)
    t.callbacks[0](false) // the first state: not down
    t.callbacks[0](true)
    expect(t.advice.setHeld).toHaveBeenLastCalledWith(true)
    t.callbacks[0](false)
    expect(t.advice.setHeld).toHaveBeenLastCalledWith(true)
    t.callbacks[0](true)
    expect(t.advice.setHeld).toHaveBeenLastCalledWith(false)
  })

  it('shows on its own at game start until the key is pressed once', () => {
    for (const mode of ['hold', 'press']) {
      const t = setup({ mode, atStart: true })
      t.setActive(true)
      expect(t.advice.setHeld).toHaveBeenLastCalledWith(true)
      t.callbacks[0](false) // nothing happens until a press
      expect(t.advice.setHeld).toHaveBeenLastCalledWith(true)
      t.callbacks[0](true)
      expect(t.advice.setHeld).toHaveBeenLastCalledWith(mode === 'hold') // hold: shown while down
      t.callbacks[0](false)
      expect(t.advice.setHeld).toHaveBeenLastCalledWith(false)
      t.callbacks[0](true) // then it behaves as usual
      expect(t.advice.setHeld).toHaveBeenLastCalledWith(true)
    }
  })

  it('says so when it does not know the key', () => {
    const t = setup({ key: 'Banana' })
    t.setActive(true)
    expect(t.watcher.start).not.toHaveBeenCalled()
    expect(t.log).toHaveBeenCalledWith(expect.stringContaining('Banana'))
  })
})
