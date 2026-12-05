import { describe, expect, it, vi } from 'vitest'
import { StatsError } from '../stats/errors.js'
import { createUpdateClient } from './client.js'

const REPO = { owner: 'someone', name: 'thing' }
const release = (overrides = {}) => ({
  tag_name: 'v0.27.0',
  html_url: 'https://github.com/someone/thing/releases/tag/v0.27.0',
  name: 'Version 0.27.0',
  published_at: '2026-12-05T10:00:00Z',
  draft: false,
  prerelease: false,
  body: 'long notes that are never kept',
  ...overrides,
})

function setup(answer) {
  const http = {
    getJson: vi.fn(async (url, schema) => {
      if (answer instanceof Error) throw answer
      return schema.parse(answer)
    }),
    clearCache: vi.fn(),
  }
  return { http, client: createUpdateClient({ http, repo: REPO }) }
}

describe('the latest release', () => {
  it('reads the version and the page of the release, from the repository’s own API address', async () => {
    const t = setup(release())
    const latest = await t.client.latest()
    expect(latest).toEqual({
      kind: 'release',
      tag: 'v0.27.0',
      version: '0.27.0',
      url: 'https://github.com/someone/thing/releases/tag/v0.27.0',
      name: 'Version 0.27.0',
      publishedAt: '2026-12-05T10:00:00Z',
    })
    expect(t.http.getJson.mock.calls[0][0]).toBe(
      'https://api.github.com/repos/someone/thing/releases/latest',
    )
  })

  it('says there is none when the repository has no release (or is private)', async () => {
    const notFound = new StatsError('404', { code: 'HTTP', status: 404 })
    expect(await setup(notFound).client.latest()).toEqual({ kind: 'none' })
  })

  it('passes other failures on, and refuses a release it cannot use', async () => {
    const down = new StatsError('down', { code: 'NETWORK' })
    await expect(setup(down).client.latest()).rejects.toBe(down)
    for (const bad of [
      release({ tag_name: 'nightly' }),
      release({ draft: true }),
      release({ prerelease: true }),
      // a link to somewhere else is never handed on
      release({ html_url: 'https://evil.example/releases/tag/v0.27.0' }),
      release({ html_url: 'https://github.com/someone/other/releases/tag/v0.27.0' }),
    ]) {
      await expect(setup(bad).client.latest()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
    }
  })

  it('forgets the last answer on request', () => {
    const t = setup(release())
    t.client.forget()
    expect(t.http.clearCache).toHaveBeenCalledTimes(1)
  })
})
