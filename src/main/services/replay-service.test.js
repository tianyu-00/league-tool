import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { LcuError } from '../lcu/client.js'
import { createReplayService, parseReplay, replayBlock } from './replay-service.js'

const GAME = {
  gameId: 8062826906,
  gameVersion: '16.23.841.8428',
  gameType: 'MATCHED_GAME',
  queueId: 2400,
  endedAt: 1764620000000,
}
const CONFIG = {
  isReplaysEnabled: true,
  isReplaysForMatchHistoryEnabled: true,
  isPlayingGame: false,
  isPlayingReplay: false,
  isPatching: false,
}
const notFound = (path) => new LcuError('404', { code: 'HTTP', path, status: 404 })

function setup(routes = {}, files = []) {
  const events = new EventEmitter()
  const lcu = {
    get: vi.fn(async (path) => {
      const route = routes[path]
      if (route instanceof Error) throw route
      if (typeof route === 'function') return route()
      if (route === undefined) throw notFound(path)
      return route
    }),
    post: vi.fn(async () => null),
  }
  const connection = {
    onEvent: (listener) => {
      events.on('event', listener)
      return () => events.off('event', listener)
    },
  }
  const openPath = vi.fn(async () => '')
  const listDir = vi.fn(async () => files)
  const service = createReplayService({ lcu, connection, openPath, listDir })
  return { service, lcu, events, openPath }
}

describe('replay service', () => {
  it('returns a known game’s replay and whether replays can be used', async () => {
    const { service, lcu } = setup({
      '/lol-replays/v1/metadata/8062826906': { gameId: 8062826906, state: 'download' },
      '/lol-replays/v1/configuration': CONFIG,
    })
    expect(await service.getReplay(GAME)).toEqual({
      ok: true,
      replay: { gameId: GAME.gameId, state: 'download', progress: null },
      block: null,
    })
    expect(lcu.post).not.toHaveBeenCalled()
  })

  it('registers a game the client has not seen, then reads its replay', async () => {
    let created = false
    const { service, lcu } = setup({
      '/lol-replays/v1/metadata/8062826906': () => {
        if (!created) throw notFound('metadata')
        return { state: 'download' }
      },
      '/lol-replays/v1/configuration': CONFIG,
    })
    lcu.post.mockImplementation(async () => {
      created = true
    })
    const result = await service.getReplay(GAME)
    expect(result).toMatchObject({ ok: true, replay: { state: 'download' } })
    expect(lcu.post).toHaveBeenCalledWith('/lol-replays/v2/metadata/8062826906/create', {
      gameVersion: GAME.gameVersion,
      gameType: GAME.gameType,
      queueId: GAME.queueId,
      gameEnd: GAME.endedAt,
    })
  })

  describe('a replay whose file was deleted', () => {
    const routes = {
      '/lol-replays/v1/metadata/8062826906': { state: 'watch', downloadProgress: 100 },
      '/lol-replays/v1/configuration': CONFIG,
      '/lol-replays/v1/rofls/path': 'C:/Replays',
    }
    const watch = '/lol-replays/v1/rofls/8062826906/watch'
    const download = '/lol-replays/v1/rofls/8062826906/download'

    it('shows as downloadable, and is reset in the client before downloading', async () => {
      const { service, lcu } = setup(routes, ['EUW1-1234.rofl'])
      expect(await service.getReplay(GAME)).toMatchObject({ replay: { state: 'download' } })
      expect(await service.download(GAME.gameId)).toEqual({ ok: true })
      expect(lcu.post.mock.calls.map(([path]) => path)).toEqual([watch, download])
    })

    it('is left alone while the file is there', async () => {
      const { service, lcu } = setup(routes, ['EUW1-8062826906.rofl'])
      expect(await service.getReplay(GAME)).toMatchObject({ replay: { state: 'watch' } })
      await service.download(GAME.gameId)
      expect(lcu.post.mock.calls.map(([path]) => path)).toEqual([download])
    })
  })

  it.each([
    ['a non-numeric game id', { ...GAME, gameId: '1/../../x' }],
    ['a malformed version', { ...GAME, gameVersion: '16.23/../x' }],
    ['a malformed game type', { ...GAME, gameType: 'matched game' }],
    ['a missing end time', { ...GAME, endedAt: 0 }],
  ])('rejects %s without calling the client', async (_, game) => {
    const { service, lcu } = setup()
    expect(await service.getReplay(game)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_INPUT' },
    })
    expect(lcu.get).not.toHaveBeenCalled()
    expect(lcu.post).not.toHaveBeenCalled()
  })

  it('rejects a non-numeric game id for download and watch', async () => {
    const { service, lcu } = setup()
    expect(await service.download('1/../x')).toMatchObject({ ok: false })
    expect(await service.watch(-1)).toMatchObject({ ok: false })
    expect(lcu.post).not.toHaveBeenCalled()
  })

  it('does not ask the client to play a replay during a game', async () => {
    const { service, lcu } = setup({
      '/lol-replays/v1/configuration': { ...CONFIG, isPlayingGame: true },
    })
    expect(await service.watch(GAME.gameId)).toMatchObject({
      ok: false,
      error: { code: 'BLOCKED' },
    })
    expect(lcu.post).not.toHaveBeenCalled()
  })

  it('passes the client’s replay events on, with progress while downloading', () => {
    const { service, events } = setup()
    const seen = []
    service.onChange((replay) => seen.push(replay))
    events.emit('event', {
      uri: '/lol-replays/v1/metadata/42',
      eventType: 'Update',
      data: { state: 'downloading', downloadProgress: 37.4 },
    })
    events.emit('event', { uri: '/lol-chat/v1/me', eventType: 'Update', data: {} })
    expect(seen).toEqual([{ gameId: 42, state: 'downloading', progress: 37 }])
  })

  it('opens the replay folder the client reports, and nothing else', async () => {
    const ok = setup({
      '/lol-replays/v1/rofls/path': 'C:/Users/x/Documents/League of Legends/Replays',
    })
    expect(await ok.service.openFolder()).toEqual({ ok: true })
    expect(ok.openPath).toHaveBeenCalledWith('C:/Users/x/Documents/League of Legends/Replays')
    const relative = setup({ '/lol-replays/v1/rofls/path': '..\\Replays' })
    expect(await relative.service.openFolder()).toMatchObject({ ok: false })
    expect(relative.openPath).not.toHaveBeenCalled()
  })
})

describe('parseReplay / replayBlock', () => {
  it('ignores leftover progress outside downloading and unknown states', () => {
    expect(parseReplay(1, { state: 'download', downloadProgress: 2113232725 })).toEqual({
      gameId: 1,
      state: 'download',
      progress: null,
    })
    expect(parseReplay(1, { state: 'downloading', downloadProgress: 2113232725 }).progress).toBe(
      100,
    )
    expect(parseReplay(1, { state: 'somethingNew' }).state).toBe('error')
  })

  it('reads why replays are unavailable', () => {
    expect(replayBlock(CONFIG)).toBeNull()
    expect(replayBlock({ ...CONFIG, isReplaysForMatchHistoryEnabled: false })).toBe('disabled')
    expect(replayBlock({ ...CONFIG, isPlayingReplay: true })).toBe('in-game')
    expect(replayBlock({ ...CONFIG, isPatching: true })).toBe('patching')
    expect(replayBlock(null)).toBe('disabled')
  })
})
