import { describe, expect, it, vi } from 'vitest'
import { createChatNote, setupLine } from './chat-note.js'

const ROOMS = [
  { id: 'club@x.pvp.net', type: 'club' },
  { id: 'abc123@champ-select.eu1.pvp.net', type: 'championSelect' },
]

function setup({ on = true, rooms = ROOMS } = {}) {
  const lcu = { get: vi.fn(async () => rooms), post: vi.fn(async () => ({})) }
  const note = createChatNote({ lcu, settings: { get: () => ({ mayhemChatNote: on }) } })
  return { lcu, note }
}

describe('the chat note', () => {
  it('sends one celebration line to the champion select chat, when turned on', async () => {
    const t = setup()
    await t.note('Set up for Ashe: runes')
    expect(t.lcu.post).toHaveBeenCalledTimes(1)
    expect(t.lcu.post).toHaveBeenCalledWith(
      '/lol-chat/v1/conversations/abc123@champ-select.eu1.pvp.net/messages',
      { body: 'Set up for Ashe: runes', type: 'celebration' },
    )
  })

  it('sends nothing when it is off, outside a champion select, or to an odd room id', async () => {
    const off = setup({ on: false })
    await off.note('x')
    expect(off.lcu.get).not.toHaveBeenCalled()
    expect(off.lcu.post).not.toHaveBeenCalled()
    vi.useFakeTimers()
    const none = setup({ rooms: [{ id: 'club@x.pvp.net', type: 'club' }] })
    const waiting = none.note('x')
    await vi.runAllTimersAsync()
    await waiting
    vi.useRealTimers()
    expect(none.lcu.post).not.toHaveBeenCalled()
    const odd = setup({ rooms: [{ id: '../x', type: 'championSelect' }] })
    await odd.note('x')
    expect(odd.lcu.post).not.toHaveBeenCalled()
  })

  it('waits for the champion select room when the import beat it', async () => {
    vi.useFakeTimers()
    const t = setup({ rooms: [] })
    t.lcu.get
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValue([{ id: 'abc123@champ-select.eu1.pvp.net', type: 'championSelect' }])
    const sent = t.note('x')
    await vi.runAllTimersAsync()
    await sent
    vi.useRealTimers()
    expect(t.lcu.post).toHaveBeenCalledTimes(1)
  })

  it('never throws, whatever the chat does', async () => {
    const t = setup()
    t.lcu.post.mockRejectedValue(new Error('no'))
    await expect(t.note('x')).resolves.toBeUndefined()
    t.lcu.get.mockRejectedValue(new Error('down'))
    await expect(t.note('x')).resolves.toBeUndefined()
  })
})

describe('the line', () => {
  it('lists what was set up, with a tick, in the same order every time', () => {
    expect(setupLine(['spells', 'runes', 'items'], 'Ashe')).toBe(
      '[League Tool] Ashe - Summoner Spells ✔, Runes ✔, Item Set ✔',
    )
    expect(setupLine(['items', 'spells'], 'Ashe')).toBe(
      '[League Tool] Ashe - Summoner Spells ✔, Item Set ✔',
    )
    expect(setupLine(['runes'], 'Ashe')).toBe('[League Tool] Ashe - Runes ✔')
    // without a champion name it is just the list
    expect(setupLine(['runes'], null)).toBe('[League Tool] Runes ✔')
  })
})
