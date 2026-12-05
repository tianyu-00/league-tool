import { describe, expect, it, vi } from 'vitest'
import { createBenchService } from './bench-service.js'

const state = (overrides = {}) => ({
  active: true,
  benchEnabled: true,
  phase: 'BAN_PICK',
  bench: [103, 51],
  ...overrides,
})

function setup(current = state()) {
  const lcu = { post: vi.fn(async () => ({})) }
  const service = createBenchService({ lcu, champSelect: { get: () => current } })
  return { lcu, service }
}

describe('swapping with the bench', () => {
  it('swaps with a champion that is on the bench', async () => {
    const t = setup()
    expect(await t.service.swap(103)).toEqual({ ok: true })
    expect(t.lcu.post).toHaveBeenCalledWith('/lol-champ-select/v1/session/bench/swap/103')
  })

  it('refuses a champion that is not on the bench, a bad id, and a mode without a bench', async () => {
    const t = setup()
    expect((await t.service.swap(7)).error.code).toBe('NOT_ON_BENCH')
    for (const bad of [0, -1, 1.5, '103', null]) {
      expect((await t.service.swap(bad)).error.code).toBe('INVALID_INPUT')
    }
    const none = setup(state({ benchEnabled: false, bench: [] }))
    expect((await none.service.swap(103)).error.code).toBe('NOT_IN_CHAMP_SELECT')
    const outside = setup(state({ active: false }))
    expect((await outside.service.swap(103)).ok).toBe(false)
    const late = setup(state({ phase: 'GAME_STARTING' }))
    expect((await late.service.swap(103)).error.code).toBe('TOO_LATE')
    for (const x of [t, none, outside, late]) expect(x.lcu.post).not.toHaveBeenCalled()
  })

  it('reports a swap the client refuses', async () => {
    const t = setup()
    t.lcu.post.mockRejectedValueOnce(new Error('409'))
    expect((await t.service.swap(103)).error.code).toBe('FAILED')
  })
})
