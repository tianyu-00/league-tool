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
