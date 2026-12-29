import { describe, expect, it, vi } from 'vitest'
import { createAdviceHotkey } from './advice-hotkey.js'

function setup({ taken = false } = {}) {
  let active = false
  let key = 'Alt+I'
  const adviceListeners = []
  const settingsListeners = []
  const callbacks = {}
  const globalShortcut = {
    register: vi.fn((k, fn) => (taken ? false : ((callbacks[k] = fn), true))),
    unregister: vi.fn(),
  }
  const advice = {
    get: () => ({ active }),
    onChange: (fn) => (adviceListeners.push(fn), () => {}),
    toggle: vi.fn(),
  }
  const log = vi.fn()
  createAdviceHotkey({
    globalShortcut,
    advice,
    settings: {
      get: () => ({ adviceHotkey: key }),
      onChange: (fn) => (settingsListeners.push(fn), () => {}),
    },
    log,
  })
  return {
    globalShortcut,
    advice,
    log,
    callbacks,
    setActive(next) {
      active = next
      for (const fn of adviceListeners) fn()
    },
    setKey(next) {
      key = next
      for (const fn of settingsListeners) fn()
    },
  }
}

describe('the item advice hotkey', () => {
  it('is taken only while the advice is working, and toggles it', () => {
    const t = setup()
    expect(t.globalShortcut.register).not.toHaveBeenCalled()
    t.setActive(true)
    expect(t.globalShortcut.register).toHaveBeenCalledWith('Alt+I', expect.any(Function))
    t.callbacks['Alt+I']()
    expect(t.advice.toggle).toHaveBeenCalled()
    t.setActive(false)
    expect(t.globalShortcut.unregister).toHaveBeenCalledWith('Alt+I')
  })

  it('moves to a new key when the setting changes', () => {
    const t = setup()
    t.setActive(true)
    t.setKey('Alt+O')
    expect(t.globalShortcut.unregister).toHaveBeenCalledWith('Alt+I')
    expect(t.globalShortcut.register).toHaveBeenLastCalledWith('Alt+O', expect.any(Function))
  })

  it('says so when another program has the key', () => {
    const t = setup({ taken: true })
    t.setActive(true)
    expect(t.log).toHaveBeenCalledWith(expect.stringContaining('taken'))
  })
})
