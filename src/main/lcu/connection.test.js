import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LcuConnection } from './connection.js'

const CREDS = { pid: 1, port: 1234, password: 'pw', protocol: 'https', source: 'lockfile' }

class FakeSocket extends EventEmitter {
  open() {
    this.emit('open')
  }
  close() {
    this.emit('close', { code: 1006, reason: '' })
  }
}

function setup({ credentials = [CREDS] } = {}) {
  const queue = [...credentials]
  const findCredentials = vi.fn(async () => (queue.length ? queue.shift() : null))
  const sockets = []
  const client = { setCredentials: vi.fn() }
  const connection = new LcuConnection({
    client,
    findCredentials,
    createSocket: () => {
      const socket = new FakeSocket()
      sockets.push(socket)
      return socket
    },
    pollIntervalMs: 3000,
    processLookupEvery: 3,
    backoffMs: 1000,
    maxBackoffMs: 4000,
  })
  const statuses = []
  connection.on('status', (s) => statuses.push(s))
  return { connection, findCredentials, sockets, client, statuses, queue }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('LcuConnection', () => {
  it('polls until the client appears, then connects and hands credentials to the client', async () => {
    const { connection, findCredentials, sockets, client, statuses } = setup({
      credentials: [null, null, CREDS],
    })
    connection.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(sockets).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(6000)
    expect(findCredentials).toHaveBeenCalledTimes(3)
    expect(connection.state).toBe('connecting')
    expect(client.setCredentials).not.toHaveBeenCalledWith(CREDS)

    sockets[0].open()
    expect(connection.state).toBe('connected')
    expect(client.setCredentials).toHaveBeenLastCalledWith(CREDS)
    expect(statuses).toEqual(['connecting', 'connected'])
  })

  it('only uses the slow process lookup on every Nth poll', async () => {
    const { connection, findCredentials } = setup({ credentials: [] })
    connection.start()
    await vi.advanceTimersByTimeAsync(5 * 3000)
    const flags = findCredentials.mock.calls.map(([options]) => options.useProcess)
    expect(flags).toEqual([true, false, false, true, false, false])
  })

  it('goes back to polling and reconnects with new credentials when the client exits', async () => {
    const next = { ...CREDS, port: 5678, password: 'new' }
    const { connection, sockets, client, statuses, queue } = setup()
    connection.start()
    await vi.advanceTimersByTimeAsync(0)
    sockets[0].open()

    sockets[0].close()
    expect(connection.state).toBe('disconnected')
    expect(client.setCredentials).toHaveBeenLastCalledWith(null)

    queue.push(null, next) // client restarting: one empty poll, then the new lockfile
    await vi.advanceTimersByTimeAsync(6000)
    sockets[1].open()
    expect(client.setCredentials).toHaveBeenLastCalledWith(next)
    expect(statuses).toEqual(['connecting', 'connected', 'disconnected', 'connecting', 'connected'])
  })

  it('backs off exponentially, capped, while the socket fails to open', async () => {
    const { connection, findCredentials, sockets } = setup({ credentials: Array(6).fill(CREDS) })
    connection.start()
    await vi.advanceTimersByTimeAsync(0)

    const gaps = []
    for (let i = 0; i < 4; i++) {
      sockets.at(-1).close() // e.g. client still starting, or stale lockfile
      const calls = findCredentials.mock.calls.length
      let waited = 0
      while (findCredentials.mock.calls.length === calls) {
        await vi.advanceTimersByTimeAsync(500)
        waited += 500
      }
      gaps.push(waited)
    }
    expect(gaps).toEqual([1000, 2000, 4000, 4000])

    sockets.at(-1).open()
    sockets.at(-1).close() // after a successful connect, failures reset
    expect(connection.state).toBe('disconnected')
  })

  it('stays connecting while retrying, and reports disconnected once the client is gone', async () => {
    const { connection, sockets, statuses } = setup({ credentials: [CREDS, CREDS] })
    connection.start()
    await vi.advanceTimersByTimeAsync(0)
    sockets[0].close()
    await vi.advanceTimersByTimeAsync(1000)
    sockets[1].close()
    expect(connection.state).toBe('connecting')

    await vi.advanceTimersByTimeAsync(2000) // next lookup finds nothing
    expect(statuses).toEqual(['connecting', 'disconnected'])
  })

  it('stop() closes the socket, clears credentials and stops polling', async () => {
    const { connection, findCredentials, sockets, client } = setup()
    connection.start()
    await vi.advanceTimersByTimeAsync(0)
    sockets[0].open()

    connection.stop()
    expect(connection.state).toBe('disconnected')
    expect(client.setCredentials).toHaveBeenLastCalledWith(null)
    const calls = findCredentials.mock.calls.length
    await vi.advanceTimersByTimeAsync(60_000)
    expect(findCredentials).toHaveBeenCalledTimes(calls)
  })
})
