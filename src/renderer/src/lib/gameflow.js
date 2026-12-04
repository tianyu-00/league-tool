/** Readable names for LCU gameflow phases. Unknown phases are shown as they come. */
const PHASE_LABELS = {
  None: 'Idle',
  Lobby: 'In lobby',
  Matchmaking: 'In queue',
  ReadyCheck: 'Match found',
  ChampSelect: 'Champion select',
  GameStart: 'Game starting',
  InProgress: 'In game',
  Reconnect: 'Reconnect needed',
  WaitingForStats: 'Waiting for stats',
  PreEndOfGame: 'Game ending',
  EndOfGame: 'Post-game',
}

/**
 * How a phase is shown: `idle` (grey), `active` (accent: lobby, champ select), `waiting`
 * (amber, pulsing: queue, ready check), `playing` (green), `after` (muted: post-game).
 *
 * @typedef {'idle' | 'active' | 'waiting' | 'playing' | 'after'} PhaseTone
 * @type {Record<string, PhaseTone>}
 */
const PHASE_TONES = {
  None: 'idle',
  Lobby: 'active',
  ChampSelect: 'active',
  Matchmaking: 'waiting',
  ReadyCheck: 'waiting',
  GameStart: 'playing',
  InProgress: 'playing',
  Reconnect: 'waiting',
  WaitingForStats: 'after',
  PreEndOfGame: 'after',
  EndOfGame: 'after',
}

/** @param {string | null} phase */
export function phaseLabel(phase) {
  if (!phase) return null
  return PHASE_LABELS[phase] ?? phase
}

/**
 * @param {string | null} phase
 * @returns {PhaseTone}
 */
export function phaseTone(phase) {
  return (phase && PHASE_TONES[phase]) || 'idle'
}

const IN_GAME = new Set(['InProgress', 'Reconnect'])

/**
 * Whether the match just started: the client went into the game from something that is not a game
 * (the champion select, the loading screen). Not a reconnect into a running game, and not the
 * first value after the app opened (null), which may be a game that was already running.
 *
 * @param {string | null} previous  The phase before.
 * @param {string | null} next  The phase now.
 */
export const gameStarted = (previous, next) =>
  previous !== null && !IN_GAME.has(previous) && next === 'InProgress'
