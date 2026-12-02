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

/** @param {string | null} phase */
export function phaseLabel(phase) {
  if (!phase) return null
  return PHASE_LABELS[phase] ?? phase
}
