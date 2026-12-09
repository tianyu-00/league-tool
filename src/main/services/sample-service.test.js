import { describe, expect, it, vi } from 'vitest'
import { createSampleService } from './sample-service.js'

const SUMMARY = { players: [{ isMe: true }] }

describe('the debug sample game', () => {
  it('does nothing unless debug mode is on', async () => {
    const postGame = { loadLast: vi.fn() }
    const matchRoster = { loadSample: vi.fn() }
    const sample = createSampleService({ debugLog: { isOn: () => false }, postGame, matchRoster })
    expect(await sample.load()).toMatchObject({ ok: false })
    expect(postGame.loadLast).not.toHaveBeenCalled()
  })

  it('shows the last game on the post-game page and as the current match', async () => {
    const postGame = { loadLast: vi.fn(async () => SUMMARY) }
    const matchRoster = { loadSample: vi.fn() }
    const sample = createSampleService({ debugLog: { isOn: () => true }, postGame, matchRoster })
    expect(await sample.load()).toEqual({ ok: true })
    expect(matchRoster.loadSample).toHaveBeenCalledWith(SUMMARY)
  })

  it('says so when the client has no finished game', async () => {
    const matchRoster = { loadSample: vi.fn() }
    const sample = createSampleService({
      debugLog: { isOn: () => true },
      postGame: { loadLast: async () => null },
      matchRoster,
    })
    expect(await sample.load()).toMatchObject({ ok: false })
    expect(matchRoster.loadSample).not.toHaveBeenCalled()
  })
})
