import { EventEmitter } from 'node:events'
import { createSgpClient } from '../sgp/client.js'
import { SgpError } from '../sgp/errors.js'
import { createRegion } from '../sgp/hosts.js'
import { createTokenProvider } from '../sgp/tokens.js'

/** @typedef {import('../lcu/client.js').LcuClient} LcuClient */
/** @typedef {import('./client-state-service.js').ClientStateService} ClientStateService */
/** @typedef {import('./client-state-service.js').ClientState} ClientState */

/**
 * Whether remote data (SGP) works for the logged-in player.
 *
 * @typedef {Object} SgpStatus
 * @property {'unavailable' | 'checking' | 'ok' | 'error'} state
 *   unavailable: client closed or not logged in. error: see `error`.
 * @property {string | null} region  Platform id, e.g. `EUW1`.
 * @property {string | null} error  Plain-language reason when state is `error`.
 */

// Where the client keeps what SGP needs (verified, see docs/sgp.md).
const CONFIG = '/lol-client-config/v3/client-config/lol.client_settings.'
const LCU = {
  leagueEdge: `${CONFIG}league_edge.url`,
  platformEdge: `${CONFIG}player_platform_edge.url`,
  chatMe: '/lol-chat/v1/me',
  entitlements: '/entitlements/v1/token',
  sessionToken: '/lol-league-session/v1/league-session-token',
}

/**
 * Plain-language text for the UI. Never includes tokens or raw responses.
 *
 * @param {unknown} error
 */
export function describeSgpError(error) {
  if (!(error instanceof SgpError)) return 'Something went wrong while contacting Riot.'
  switch (error.code) {
    case 'NO_TOKEN':
      return 'The League client did not provide a login token. Make sure you are logged in.'
    case 'UNSUPPORTED_REGION':
      return "The League client did not report Riot's servers for this region."
    case 'RATE_LIMITED':
      return `Riot is limiting requests. Try again in ${Math.ceil((error.retryAfterMs ?? 30_000) / 1000)} s.`
    case 'TIMEOUT':
    case 'NETWORK':
      return "Could not reach Riot's servers. Check your internet connection."
    case 'INVALID_INPUT':
      return 'Unknown player.'
    case 'INVALID_RESPONSE':
      return "Riot's servers answered in an unexpected format. The app may need an update."
    case 'HTTP':
      return error.status === 403
        ? 'Riot refused the request (403). Try logging out and back in.'
        : `Riot's servers returned an error (${error.status}).`
    default:
      return 'Something went wrong while contacting Riot.'
  }
}

/**
 * Remote data for the logged-in player. Reads hosts, platform id and tokens from the LCU, and
 * checks once per login that both SGP hosts answer. Everything is dropped when the client
 * disconnects, the player logs out or the account changes.
 *
 * @param {{
 *   lcu: Pick<LcuClient, 'get'>,
 *   clientState: ClientStateService,
 *   fetchImpl?: typeof fetch,
 *   limiter?: import('../sgp/rate-limit.js').SgpRateLimiter,
 * }} deps
 */
export function createSgpService({ lcu, clientState, fetchImpl, limiter }) {
  const emitter = new EventEmitter()

  /** @type {import('../sgp/hosts.js').SgpRegion | null} */
  let region = null
  /** @type {string | null} puuid the current session belongs to */
  let puuid = null
  /** @type {SgpStatus} */
  let status = { state: 'unavailable', region: null, error: null }
  // Bumped on every login/logout so a check that finishes late cannot overwrite newer state.
  let session = 0

  const tokens = createTokenProvider({
    fetchToken: async (kind) =>
      kind === 'rso' ? (await lcu.get(LCU.entitlements))?.accessToken : lcu.get(LCU.sessionToken),
  })
  const client = createSgpClient({
    tokens,
    getRegion: () => region,
    ...(fetchImpl && { fetchImpl }),
    ...(limiter && { limiter }),
  })

  /** @param {SgpStatus} next */
  function setStatus(next) {
    if (JSON.stringify(next) === JSON.stringify(status)) return
    status = next
    emitter.emit('change', status)
  }

  function forgetSession() {
    session++
    region = null
    puuid = null
    tokens.reset()
    client.clearCache()
  }

  async function loadRegion() {
    const [leagueEdgeUrl, platformEdgeUrl, me] = await Promise.all([
      lcu.get(LCU.leagueEdge),
      lcu.get(LCU.platformEdge),
      lcu.get(LCU.chatMe),
    ])
    return createRegion({ leagueEdgeUrl, platformEdgeUrl, platformId: me?.platformId })
  }

  /** One request per endpoint kind: proves both hosts and both tokens work. */
  async function check() {
    const current = session
    const player = puuid
    if (!player) return status
    setStatus({ state: 'checking', region: region?.platformId ?? null, error: null })
    try {
      if (!region) {
        const loaded = await loadRegion().catch(() => null)
        if (current !== session) return status
        region = loaded
      }
      await client.getMatchHistoryPage(player, { count: 1 })
      await client.getSummoner(player)
      if (current === session)
        setStatus({ state: 'ok', region: region?.platformId ?? null, error: null })
    } catch (error) {
      if (current === session) {
        setStatus({
          state: 'error',
          region: region?.platformId ?? null,
          error: describeSgpError(error),
        })
      }
    }
    return status
  }

  /** @param {ClientState} state */
  function onClientState(state) {
    const next = state.status === 'connected' ? (state.summoner?.puuid ?? null) : null
    if (next === puuid) return
    forgetSession()
    if (!next) {
      setStatus({ state: 'unavailable', region: null, error: null })
      return
    }
    puuid = next
    check()
  }

  clientState.onChange(onClientState)
  onClientState(clientState.get())

  return {
    /** @returns {SgpStatus} */
    getStatus: () => status,

    /** Run the check again (e.g. from a "Check again" button). Cached results are reused. */
    check,

    /**
     * @param {(status: SgpStatus) => void} listener
     * @returns {() => void} unsubscribe
     */
    onStatusChange(listener) {
      emitter.on('change', listener)
      return () => emitter.off('change', listener)
    },

    /** puuid of the logged-in player, or null. */
    getOwnPuuid: () => puuid,

    /**
     * A page of any player's match history on the logged-in player's region. Requires a login
     * (the RSO token comes from it).
     *
     * @param {string} player  puuid; validated by the SGP client.
     * @param {{ start?: number, count?: number, queueId?: number, fresh?: boolean }} [page]
     */
    getMatchHistory(player, page) {
      if (!puuid) {
        return Promise.reject(new SgpError('Not logged in', { code: 'NO_TOKEN' }))
      }
      return client.getMatchHistoryPage(player, page)
    },

    /**
     * The logged-in player's match history.
     *
     * @param {{ start?: number, count?: number }} [page]
     */
    getOwnMatchHistory(page) {
      if (!puuid) {
        return Promise.reject(new SgpError('Not logged in', { code: 'NO_TOKEN' }))
      }
      return client.getMatchHistoryPage(puuid, page)
    },
  }
}

/** @typedef {ReturnType<typeof createSgpService>} SgpService */
