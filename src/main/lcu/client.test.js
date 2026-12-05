import http from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createLcuClient } from './client.js'

// Plain-HTTP stand-in for the LCU; the client picks the transport from `protocol`.
let server
let port
const seen = []

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, auth: req.headers.authorization, body })
      const routes = {
        '/json': [200, '{"phase":"Lobby"}'],
        '/empty': [204, ''],
        '/missing': [404, '{"errorCode":"RPC_ERROR","httpStatus":404,"message":"Not found"}'],
        '/broken': [200, '{not json'],
        '/echo': [200, body || 'null'],
      }
      if (req.url === '/slow') return
      const [status, text] = routes[req.url] ?? [500, '']
      res.writeHead(status, { 'Content-Type': 'application/json' }).end(text)
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  port = server.address().port
})

afterAll(() => {
  server.closeAllConnections()
  server.close()
})

function connectedClient(options) {
  const client = createLcuClient(options)
  client.setCredentials({ pid: 1, port, password: 'secret', protocol: 'http', source: 'lockfile' })
  return client
}

describe('LCU client', () => {
  it('sends basic auth as riot:<password> and parses JSON', async () => {
    await expect(connectedClient().get('/json')).resolves.toEqual({ phase: 'Lobby' })
    const expected = 'Basic ' + Buffer.from('riot:secret').toString('base64')
    expect(seen.at(-1).auth).toBe(expected)
  })

  it('serialises request bodies and returns null for empty responses', async () => {
    const client = connectedClient()
    await expect(client.post('/echo', { a: 1 })).resolves.toEqual({ a: 1 })
    await expect(client.delete('/empty')).resolves.toBeNull()
  })

  it('tells the traffic hook what was sent and what came back, and never the password', async () => {
    const heard = []
    const client = connectedClient({ onTraffic: (t) => heard.push(t) })
    await client.post('/echo', { a: 1 })
    await client.get('/missing').catch(() => {})
    await client.get('/json')
    expect(heard).toHaveLength(3)
    expect(heard[0]).toMatchObject({
      method: 'POST',
      path: '/echo',
      status: 200,
      request: { a: 1 },
      response: { a: 1 },
    })
    expect(heard[0].ms).toBeGreaterThanOrEqual(0)
    // a refusal: the status and the client's own words
    expect(heard[1]).toMatchObject({ method: 'GET', path: '/missing', status: 404 })
    expect(heard[1].error).toContain('Not found')
    expect(heard[2].response).toEqual({ phase: 'Lobby' })
    expect(JSON.stringify(heard)).not.toContain('secret') // the lockfile password
  })

  it('is not disturbed by a traffic hook that throws', async () => {
    const client = connectedClient({
      onTraffic: () => {
        throw new Error('the log is broken')
      },
    })
    await expect(client.get('/json')).resolves.toEqual({ phase: 'Lobby' })
    await expect(client.get('/missing')).rejects.toMatchObject({ code: 'HTTP', status: 404 })
  })

  it('fails with NOT_CONNECTED when no credentials are set', async () => {
    await expect(createLcuClient().get('/json')).rejects.toMatchObject({ code: 'NOT_CONNECTED' })
  })

  it('fails with NOT_CONNECTED when the client is not listening', async () => {
    const client = createLcuClient()
    client.setCredentials({ pid: 1, port: 1, password: 'x', protocol: 'http', source: 'lockfile' })
    await expect(client.get('/json')).rejects.toMatchObject({ code: 'NOT_CONNECTED' })
  })

  it('maps non-2xx to HTTP errors with the status and LCU message, without the password', async () => {
    const error = await connectedClient()
      .get('/missing')
      .catch((e) => e)
    expect(error).toMatchObject({ code: 'HTTP', status: 404, path: '/missing' })
    expect(error.message).toContain('Not found')
    expect(error.message).not.toContain('secret')
  })

  it('maps invalid JSON to BAD_RESPONSE and slow responses to TIMEOUT', async () => {
    await expect(connectedClient().get('/broken')).rejects.toMatchObject({ code: 'BAD_RESPONSE' })
    await expect(connectedClient({ timeoutMs: 50 }).get('/slow')).rejects.toMatchObject({
      code: 'TIMEOUT',
    })
  })
})
