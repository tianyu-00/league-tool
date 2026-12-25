/**
 * The game modes the build automations know (spells, item set, runes), by queue. Each one says
 * which OP.GG data to use, which game mode the client's spell list knows it by, on which map the
 * item set shows, whether a role matters, and whether the game has runes at all. A queue that is
 * not listed (TFT, tutorials ...) gets no automations.
 *
 * @typedef {Object} BuildMode
 * @property {'mayhem' | 'arena' | 'aram' | 'rift' | 'urf'} key
 * @property {'aram' | 'ranked' | 'urf' | 'arena'} opgg  The OP.GG data route.
 * @property {'KIWI' | 'CHERRY' | 'ARAM' | 'CLASSIC' | 'URF'} gameMode  The client's name for the mode.
 * @property {11 | 12 | 30} mapId  Summoner's Rift is 11, Howling Abyss 12, Arena 30.
 * @property {boolean} positional  The build depends on the role (Summoner's Rift).
 * @property {boolean} runes  The game has runes (ARAM: Mayhem and Arena do not).
 * @property {boolean} spells  The game has summoner spells to set (Arena has none).
 */

/** @type {Record<BuildMode['key'], BuildMode>} */
export const BUILD_MODES = {
  // Mayhem has no build data of its own: normal ARAM's is used.
  mayhem: {
    key: 'mayhem',
    opgg: 'aram',
    gameMode: 'KIWI',
    mapId: 12,
    positional: false,
    runes: false,
    spells: true,
  },
  // Arena has builds of its own (boots, core builds, prismatic items) but no spells or runes.
  arena: {
    key: 'arena',
    opgg: 'arena',
    gameMode: 'CHERRY',
    mapId: 30,
    positional: false,
    runes: false,
    spells: false,
  },
  aram: {
    key: 'aram',
    opgg: 'aram',
    gameMode: 'ARAM',
    mapId: 12,
    positional: false,
    runes: true,
    spells: true,
  },
  rift: {
    key: 'rift',
    opgg: 'ranked',
    gameMode: 'CLASSIC',
    mapId: 11,
    positional: true,
    runes: true,
    spells: true,
  },
  urf: {
    key: 'urf',
    opgg: 'urf',
    gameMode: 'URF',
    mapId: 11,
    positional: false,
    runes: true,
    spells: true,
  },
}

/** @type {Record<number, BuildMode['key']>} */
const QUEUES = {
  2400: 'mayhem', // matchmade
  3270: 'mayhem', // custom
  2410: 'mayhem', // peak
  1700: 'arena',
  1710: 'arena',
  1750: 'arena', // Arena 3x6
  450: 'aram',
  400: 'rift', // normal draft
  420: 'rift', // ranked solo/duo
  430: 'rift', // normal blind
  440: 'rift', // ranked flex
  490: 'rift', // quickplay
  700: 'rift', // clash
  3100: 'rift', // custom
  900: 'urf',
  1900: 'urf',
}

/**
 * @param {number | null | undefined} queueId
 * @returns {BuildMode | null}  Null for a queue without build automations.
 */
export function buildModeFor(queueId) {
  const key = queueId == null ? undefined : QUEUES[queueId]
  return key ? BUILD_MODES[key] : null
}

/** The client's role names, as OP.GG names them in its routes. */
const POSITIONS = /** @type {Record<string, 'top' | 'jungle' | 'mid' | 'adc' | 'support'>} */ ({
  top: 'top',
  jungle: 'jungle',
  middle: 'mid',
  mid: 'mid',
  bottom: 'adc',
  adc: 'adc',
  utility: 'support',
  support: 'support',
})

/**
 * OP.GG's role for the client's `assignedPosition` (`utility`, `bottom` ...).
 *
 * @param {string | null | undefined} position
 * @returns {'top' | 'jungle' | 'mid' | 'adc' | 'support' | null}  Null when it is empty or unknown.
 */
export const opggPosition = (position) => POSITIONS[String(position ?? '').toLowerCase()] ?? null

/**
 * A mode and role asked for in a request (from the page): the modes that have their own build data
 * (not Mayhem or Arena, which have their own calls) and, for Summoner's Rift, a role. Anything else is refused.
 *
 * @param {unknown} mode  `aram`, `rift` or `urf`.
 * @param {unknown} position
 * @returns {{ mode: BuildMode, position: string | null } | null}
 */
export function parseBuildRequest(mode, position) {
  const found = typeof mode === 'string' ? BUILD_MODES[/** @type {'aram'} */ (mode)] : undefined
  if (!found || found.key === 'mayhem' || found.key === 'arena') return null
  if (position === null || position === undefined || position === '') {
    return { mode: found, position: null }
  }
  const role = typeof position === 'string' ? opggPosition(position) : null
  // A role only means something on Summoner's Rift.
  return found.positional && role ? { mode: found, position: role } : null
}
