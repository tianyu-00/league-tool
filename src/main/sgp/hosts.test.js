import { describe, expect, it } from 'vitest'
import { createRegion, parseHostUrl, resolveEndpoint } from './hosts.js'

// Values as the live EUW client reports them.
const EUW = createRegion({
  leagueEdgeUrl: 'https://euw-red.lol.sgp.pvp.net',
  platformEdgeUrl: 'https://euc1-red.pp.sgp.pvp.net',
  platformId: 'EUW1',
})

describe('parseHostUrl', () => {
  it('keeps the origin of an SGP host', () => {
    expect(parseHostUrl('https://euw-red.lol.sgp.pvp.net')).toBe('https://euw-red.lol.sgp.pvp.net')
    expect(parseHostUrl(' https://euc1-red.pp.sgp.pvp.net/some/path/ ')).toBe(
      'https://euc1-red.pp.sgp.pvp.net',
    )
  })

  it.each([
    ['plain http', 'http://euw-red.lol.sgp.pvp.net'],
    ['another domain', 'https://example.com'],
    ['lookalike domain', 'https://euw-red.lol.sgp.pvp.net.example.com'],
    ['suffix without dot', 'https://evilsgp.pvp.net'],
    ['credentials in URL', 'https://user:pw@euw-red.lol.sgp.pvp.net'],
    ['not a URL', 'euw-red.lol.sgp.pvp.net'],
    ['not a string', null],
  ])('rejects %s', (_, raw) => {
    expect(parseHostUrl(raw)).toBeNull()
  })
})

describe('resolveEndpoint', () => {
  it('sends match history to the platform edge with the RSO token', () => {
    expect(resolveEndpoint('matchHistory', EUW)).toEqual({
      baseUrl: 'https://euc1-red.pp.sgp.pvp.net',
      token: 'rso',
    })
  })

  it('sends summoner lookups to the league edge with the session token', () => {
    expect(resolveEndpoint('summoner', EUW)).toEqual({
      baseUrl: 'https://euw-red.lol.sgp.pvp.net',
      token: 'session',
    })
  })

  it('fails with UNSUPPORTED_REGION when the host is missing or was rejected', () => {
    const partial = createRegion({
      leagueEdgeUrl: 'https://euw-red.lol.sgp.pvp.net',
      platformEdgeUrl: 'https://example.com',
      platformId: 'EUW1',
    })
    expect(() => resolveEndpoint('matchHistory', partial)).toThrow(
      expect.objectContaining({ name: 'SgpError', code: 'UNSUPPORTED_REGION' }),
    )
    expect(() => resolveEndpoint('summoner', null)).toThrow(
      expect.objectContaining({ code: 'UNSUPPORTED_REGION' }),
    )
  })

  it('keeps only well-formed platform ids', () => {
    expect(EUW.platformId).toBe('EUW1')
    expect(createRegion({ platformId: 'euw1; drop' }).platformId).toBeNull()
  })
})
