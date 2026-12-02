import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LcuError } from '../lcu/client.js'
import { createClientStateService } from './client-state-service.js'

const RAW_SUMMONER = {
  accountId: 1,
  displayName: '',
  gameName: 'Tester',
  tagLine: 'EUW',
  puuid: 'puuid-1',
  summonerLevel: 123,
  profileIconId: 29,
  privacy: 'PUBLIC',
}
const SUMMONER = {
  gameName: 'Tester',
  tagLine: 'EUW',
  puuid: 'puuid-1',
  summonerLevel: 123,
  profileIconId: 29,
}

const notFound = (path) => new LcuError('404', { code: 'HTTP', path, status: 404 })

function setup(responses) {
  const emitter = new EventEmitter()
  let status = 'disconnected'
  const connection = {
    getStatus: () => status,
    onStatusChange: (fn) => (emitter.on('status', fn), () => emitter.off('status', fn)),
    onEvent: (fn) => (emitter.on('event', fn), () => emitter.off('event', fn)),
  }
  const lcu = {
    get: vi.fn(async (uri) => {
      const queue = responses[uri]
      const next = queue.length > 1 ? queue.shift() : queue[0]
      if (next instanceof Error) throw next
      return next
    }),
  }
  const service = createClientStateService({ connection, lcu, retries: 3, retryDelayMs: 1000 })
  const setStatus = (next) => {
    status = next
    emitter.emit('status', next)
  }
  const event = (uri, eventType, data) => emitter.emit('event', { uri, eventType, data })
  return { service, lcu, setStatus, event }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('client state service', () => {
  it('loads a normalised summoner and the phase on connect', async () => {
    const { service, setStatus } = setup({
      '/lol-summoner/v1/current-summoner': [RAW_SUMMONER],
      '/lol-gameflow/v1/gameflow-phase': ['Lobby'],
    })
    setStatus('connecting')
    setStatus('connected')
    await vi.advanceTimersByTimeAsync(0)
    expect(service.get()).toEqual({ status: 'connected', summoner: SUMMONER, phase: 'Lobby' })
  })

  it('retries while the client is still starting, then gives up quietly', async () => {
    const summonerUri = '/lol-summoner/v1/current-summoner'
    const { service, lcu, setStatus } = setup({
      [summonerUri]: [notFound(summonerUri), notFound(summonerUri), RAW_SUMMONER],
      '/lol-gameflow/v1/gameflow-phase': [notFound('phase')],
    })
    setStatus('connected')
    await vi.advanceTimersByTimeAsync(2000)
    expect(service.get().summoner).toEqual(SUMMONER)

    await vi.advanceTimersByTimeAsync(10_000)
    expect(service.get().phase).toBeNull()
    const phaseCalls = lcu.get.mock.calls.filter(([uri]) => uri.includes('gameflow'))
    expect(phaseCalls).toHaveLength(4) // first try + 3 retries
  })

  it('follows websocket events and ignores unrelated URIs', async () => {
    const { service, setStatus, event } = setup({
      '/lol-summoner/v1/current-summoner': [RAW_SUMMONER],
      '/lol-gameflow/v1/gameflow-phase': ['None'],
    })
    setStatus('connected')
    await vi.advanceTimersByTimeAsync(0)
    const changes = vi.fn()
    service.onChange(changes)

    event('/lol-gameflow/v1/gameflow-phase', 'Update', 'Matchmaking')
    event('/lol-summoner/v1/current-summoner/summoner-profile', 'Update', { regalia: {} })
    event('/lol-summoner/v1/current-summoner', 'Update', { ...RAW_SUMMONER, summonerLevel: 124 })
    expect(service.get().phase).toBe('Matchmaking')
    expect(service.get().summoner?.summonerLevel).toBe(124)
    expect(changes).toHaveBeenCalledTimes(2)
  })

  it('clears summoner and phase on disconnect and drops late results from the old session', async () => {
    const summonerUri = '/lol-summoner/v1/current-summoner'
    const { service, setStatus } = setup({
      [summonerUri]: [notFound(summonerUri), RAW_SUMMONER],
      '/lol-gameflow/v1/gameflow-phase': ['Lobby'],
    })
    setStatus('connected')
    await vi.advanceTimersByTimeAsync(0)
    expect(service.get().phase).toBe('Lobby')

    setStatus('disconnected') // summoner retry still pending
    await vi.advanceTimersByTimeAsync(5000)
    expect(service.get()).toEqual({ status: 'disconnected', summoner: null, phase: null })
  })
})
