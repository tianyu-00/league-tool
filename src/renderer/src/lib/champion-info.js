import { buildModeFor, opggPosition } from '@shared/modes.js'

/**
 * The modes the Champion info page can show a build for. `mayhem` is the page's own data
 * (augments, combos, ARAM's build) and `arena` has its own too (placements, augments, build); the others are a plain build with runes, and `rift` has roles.
 *
 * @type {{ id: 'mayhem' | 'arena' | 'aram' | 'rift' | 'urf', label: string }[]}
 */
export const INFO_MODES = [
  { id: 'mayhem', label: 'ARAM: Mayhem' },
  { id: 'arena', label: 'Arena' },
  { id: 'aram', label: 'ARAM' },
  { id: 'rift', label: 'Summoner’s Rift' },
  { id: 'urf', label: 'URF' },
]

/** Summoner's Rift roles, as OP.GG names them in its routes. */
export const ROLES = [
  { id: 'top', label: 'Top' },
  { id: 'jungle', label: 'Jungle' },
  { id: 'mid', label: 'Mid' },
  { id: 'adc', label: 'Bottom' },
  { id: 'support', label: 'Support' },
]

/**
 * The mode of a champion select, when it has builds.
 *
 * @param {{ active: boolean, queueId: number | null }} champSelect
 * @returns {'mayhem' | 'arena' | 'aram' | 'rift' | 'urf' | null}
 */
export const modeOfChampSelect = (champSelect) =>
  champSelect.active ? (buildModeFor(champSelect.queueId)?.key ?? null) : null

/**
 * The player's own role in a champion select (Summoner's Rift), in OP.GG's names.
 *
 * @param {{ players: { isMe: boolean, position: string | null }[] }} champSelect
 */
export const roleOfPlayer = (champSelect) =>
  opggPosition(champSelect.players.find((p) => p.isMe)?.position)

/**
 * What a page choice follows while a champion select runs: it takes the value of the champion
 * select when that changes (the first assignment, a swap), a choice made by hand sticks until it
 * changes again, and the last value stays after the champion select ends. Returns the same object
 * when nothing changed.
 *
 * @template T
 * @param {{ selected: T, seen: T | null }} state  `seen`: the value last followed (null outside).
 * @param {T | null} following  The champion select's value now, or null when not following.
 */
export function follow(state, following) {
  if (following === state.seen) return state
  return { selected: following ?? state.selected, seen: following }
}
