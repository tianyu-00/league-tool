import { describe, expect, it, vi } from 'vitest'
import { bringToFront } from './window-front.js'

function fakeWindow({ minimized = false, destroyed = false } = {}) {
  const calls = []
  const note = (name) =>
    vi.fn((...args) => {
      calls.push([name, ...args])
    })
  return {
    calls,
    isDestroyed: () => destroyed,
    isMinimized: () => minimized,
    restore: note('restore'),
    show: note('show'),
    setAlwaysOnTop: note('setAlwaysOnTop'),
    moveTop: note('moveTop'),
    focus: note('focus'),
  }
}

describe('bringToFront', () => {
  it('shows the window on top and lets go of "always on top" again', () => {
    const win = fakeWindow()
    bringToFront(win)
    const names = win.calls.map(([name]) => name)
    expect(names).toEqual(['show', 'setAlwaysOnTop', 'moveTop', 'setAlwaysOnTop', 'focus'])
    expect(win.calls.filter(([name]) => name === 'setAlwaysOnTop').map(([, on]) => on)).toEqual([
      true,
      false,
    ])
  })

  it('restores a minimised window first', () => {
    const win = fakeWindow({ minimized: true })
    bringToFront(win)
    expect(win.calls[0][0]).toBe('restore')
    expect(win.calls.map(([name]) => name)).toContain('focus')
  })

  it('does nothing to a window that is gone', () => {
    const win = fakeWindow({ destroyed: true })
    bringToFront(win)
    expect(win.calls).toEqual([])
  })
})
