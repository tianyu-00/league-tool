import { SgpError } from './errors.js'

/**
 * Which SGP host and token each endpoint uses (verified on a live client, see docs/sgp.md).
 * `league` = the client's `league_edge.url`, `platform` = its `player_platform_edge.url`.
 * `rso` = RSO access token, `session` = league session token.
 *
 * @typedef {'league' | 'platform'} SgpHostKind
 * @typedef {'rso' | 'session'} SgpTokenKind
 * @typedef {{ host: SgpHostKind, token: SgpTokenKind }} SgpEndpoint
 */

/** @type {Readonly<Record<string, SgpEndpoint>>} */
export const ENDPOINTS = Object.freeze({
  matchHistory: { host: 'platform', token: 'rso' },
  summoner: { host: 'league', token: 'session' },
})

/**
 * Hosts and platform id of the logged-in player's region, as read from the client.
 *
 * @typedef {Object} SgpRegion
 * @property {string | null} league  Origin, e.g. `https://euw-red.lol.sgp.pvp.net`.
 * @property {string | null} platform  Origin, e.g. `https://euc1-red.pp.sgp.pvp.net`.
 * @property {string | null} platformId  e.g. `EUW1`.
 */

// Tokens may only ever be sent to Riot's SGP hosts.
const SGP_HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.sgp\.pvp\.net$/

/**
 * Reduce a host URL from the client config to its origin. Anything that is not an https URL on
 * an `*.sgp.pvp.net` host is rejected, so a token can never be sent elsewhere.
 *
 * @param {unknown} raw
 * @returns {string | null}
 */
export function parseHostUrl(raw) {
  if (typeof raw !== 'string') return null
  let url
  try {
    url = new URL(raw.trim())
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null
  if (!SGP_HOST.test(url.hostname)) return null
  return url.origin
}

/**
 * @param {{ leagueEdgeUrl?: unknown, platformEdgeUrl?: unknown, platformId?: unknown }} raw
 *   Values as read from the client; anything invalid becomes null.
 * @returns {SgpRegion}
 */
export function createRegion({ leagueEdgeUrl, platformEdgeUrl, platformId }) {
  return {
    league: parseHostUrl(leagueEdgeUrl),
    platform: parseHostUrl(platformEdgeUrl),
    platformId:
      typeof platformId === 'string' && /^[A-Z0-9]{2,8}$/.test(platformId) ? platformId : null,
  }
}

/**
 * Base URL and token kind for an endpoint in this region.
 *
 * @param {keyof typeof ENDPOINTS} name
 * @param {SgpRegion | null} region
 * @returns {{ baseUrl: string, token: SgpTokenKind }}
 * @throws {SgpError} UNSUPPORTED_REGION when the client did not provide a usable host.
 */
export function resolveEndpoint(name, region) {
  const endpoint = ENDPOINTS[name]
  if (!endpoint) throw new Error(`Unknown SGP endpoint: ${name}`)
  const baseUrl = region?.[endpoint.host] ?? null
  if (!baseUrl) {
    throw new SgpError(`No SGP host for ${name} in this region`, { code: 'UNSUPPORTED_REGION' })
  }
  return { baseUrl, token: endpoint.token }
}
