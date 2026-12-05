import { describe, expect, it, vi } from 'vitest'
import { createPickService } from './pick-service.js'

const state = (overrides = {}) => ({
  active: true,
  pickPending: true,
  choices: [910, 887],
  ...overrides,
})
const SESSION = {
  localPlayerCellId: 3,
  actions: [
    [
      { id: 0, actorCellId: 1, type: 'pick', isInProgress: true, completed: false },
      { id: 2, actorCellId: 3, type: 'pick', isInProgress: true, completed: false },
    ],
  ],
}

function setup(current = state(), session = SESSION) {
  const lcu = { get: vi.fn(async () => session), patch: vi.fn(async () => ({})) }
  return { lcu, service: createPickService({ lcu, champSelect: { get: () => current } }) }
}

describe('choosing a champion at the start', () => {
  it('locks in an offered champion on the player’s own pick action', async () => {
    const t = setup()
    expect(await t.service.pick(887)).toEqual({ ok: true })
    expect(t.lcu.patch).toHaveBeenCalledWith('/lol-champ-select/v1/session/actions/2', {
      championId: 887,
      completed: true,
    })
  })

  it('refuses a champion that is not on offer, a bad id, and a pick that is not open', async () => {
    const t = setup()
    expect((await t.service.pick(7)).error.code).toBe('NOT_OFFERED')
    for (const bad of [0, 1.5, '910', null]) {
      expect((await t.service.pick(bad)).error.code).toBe('INVALID_INPUT')
    }
    const idle = setup(state({ pickPending: false, choices: [] }))
    expect((await idle.service.pick(910)).error.code).toBe('NOT_PICKING')
    const noAction = setup(state(), { localPlayerCellId: 9, actions: SESSION.actions })
    expect((await noAction.service.pick(910)).error.code).toBe('NOT_PICKING')
    for (const x of [t, idle, noAction]) expect(x.lcu.patch).not.toHaveBeenCalled()
  })

  it('reports a pick the client refuses', async () => {
    const t = setup()
    t.lcu.patch.mockRejectedValueOnce(new Error('409'))
    expect((await t.service.pick(910)).error.code).toBe('FAILED')
  })
})
