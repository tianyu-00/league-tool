/**
 * The game detail's stats table: one column per player, one row per stat, in groups.
 *
 * @typedef {import('@/components/GameRow.types.js').Game} Game
 * @typedef {import('@/components/GameRow.types.js').Participant} Participant
 *
 * @typedef {Object} StatRow
 * @property {string} label
 * @property {(p: Participant, game: Game) => number} value  The number compared between players.
 * @property {(p: Participant, game: Game) => string} [text]  Display text; default: the number
 *   with thousands separators.
 * @property {'high' | 'low' | null} better  Which end is highlighted; null = no highlight.
 * @property {boolean} [always]  Shown even when every player has 0.
 *
 * @typedef {{ text: string, best: boolean }} StatCell
 * @typedef {{ title: string, rows: { label: string, cells: StatCell[] }[] }} StatGroup
 */

import { duration } from './format.js'
import { shares } from './stats.js'

const number = new Intl.NumberFormat('en')
const time = (seconds) => duration(seconds)

/** @type {{ title: string, rows: StatRow[] }[]} */
export const STAT_GROUPS = [
  {
    title: 'Combat',
    rows: [
      { label: 'Kills', value: (p) => p.kills, better: 'high', always: true },
      { label: 'Deaths', value: (p) => p.deaths, better: null, always: true },
      { label: 'Assists', value: (p) => p.assists, better: 'high', always: true },
      {
        label: 'Kill participation',
        value: (p, game) => shares(game, p).killParticipation ?? 0,
        text: (p, game) => {
          const kp = shares(game, p).killParticipation
          return kp === null ? '–' : `${Math.round(kp * 100)}%`
        },
        better: 'high',
      },
      {
        label: 'First blood',
        // 2 = took it, 1 = assisted, so the taker is highlighted.
        value: (p) => (p.stats.firstBloodKill ? 2 : p.stats.firstBloodAssist ? 1 : 0),
        text: (p) => (p.stats.firstBloodKill ? 'Kill' : p.stats.firstBloodAssist ? 'Assist' : '–'),
        better: 'high',
      },
      { label: 'Double kills', value: (p) => p.stats.doubleKills, better: 'high' },
      { label: 'Triple kills', value: (p) => p.stats.tripleKills, better: 'high' },
      { label: 'Quadra kills', value: (p) => p.stats.quadraKills, better: 'high' },
      { label: 'Penta kills', value: (p) => p.stats.pentaKills, better: 'high' },
      { label: 'Killing sprees', value: (p) => p.stats.killingSprees, better: 'high' },
      { label: 'Largest killing spree', value: (p) => p.stats.largestKillingSpree, better: 'high' },
      {
        label: 'Longest time alive',
        value: (p) => p.stats.longestTimeAliveSec,
        text: (p) => time(p.stats.longestTimeAliveSec),
        better: 'high',
      },
      {
        label: 'Time dead',
        value: (p) => p.stats.timeDeadSec,
        text: (p) => time(p.stats.timeDeadSec),
        better: 'low',
      },
      { label: 'Largest critical strike', value: (p) => p.stats.largestCrit, better: 'high' },
    ],
  },
  {
    title: 'Damage',
    rows: [
      {
        label: 'Damage to champions',
        value: (p) => p.damageToChampions,
        better: 'high',
        always: true,
      },
      { label: 'Physical', value: (p) => p.stats.physicalToChampions, better: 'high' },
      { label: 'Magic', value: (p) => p.stats.magicToChampions, better: 'high' },
      { label: 'True', value: (p) => p.stats.trueToChampions, better: 'high' },
      { label: 'Total damage dealt', value: (p) => p.stats.damageDealt, better: 'high' },
      { label: 'Damage taken', value: (p) => p.stats.damageTaken, better: 'high' },
      { label: 'Self-mitigated', value: (p) => p.stats.damageMitigated, better: 'high' },
      { label: 'Healing', value: (p) => p.stats.healing, better: 'high' },
      { label: 'Healing on teammates', value: (p) => p.stats.healingOnTeammates, better: 'high' },
      {
        label: 'Shielding on teammates',
        value: (p) => p.stats.shieldingOnTeammates,
        better: 'high',
      },
      {
        label: 'Crowd control',
        value: (p) => p.stats.ccTimeSec,
        text: (p) => `${p.stats.ccTimeSec}s`,
        better: 'high',
      },
      { label: 'Damage to buildings', value: (p) => p.stats.damageToBuildings, better: 'high' },
      { label: 'Damage to objectives', value: (p) => p.stats.damageToObjectives, better: 'high' },
    ],
  },
  {
    title: 'Vision',
    rows: [
      { label: 'Vision score', value: (p) => p.visionScore, better: 'high' },
      { label: 'Wards placed', value: (p) => p.stats.wardsPlaced, better: 'high' },
      { label: 'Wards destroyed', value: (p) => p.stats.wardsKilled, better: 'high' },
      { label: 'Control wards bought', value: (p) => p.stats.controlWardsBought, better: 'high' },
    ],
  },
  {
    title: 'Gold & objectives',
    rows: [
      { label: 'Gold earned', value: (p) => p.gold, better: 'high', always: true },
      { label: 'Gold spent', value: (p) => p.stats.goldSpent, better: 'high' },
      { label: 'CS', value: (p) => p.cs, better: 'high', always: true },
      { label: 'Turret takedowns', value: (p) => p.stats.turretTakedowns, better: 'high' },
      { label: 'Inhibitor takedowns', value: (p) => p.stats.inhibitorTakedowns, better: 'high' },
      { label: 'Objectives stolen', value: (p) => p.stats.objectivesStolen, better: 'high' },
    ],
  },
]

/**
 * Players in column order: by side (or Arena team), keeping Riot's order within a team.
 *
 * @param {Game} game
 */
export function statColumns(game) {
  const team = (p) => p.subteamId ?? p.teamId
  return [...game.participants].sort((a, b) => team(a) - team(b))
}

/**
 * The table's groups and rows for these players. Rows where every player has 0 are left out (e.g.
 * wards in ARAM, penta kills in most games) unless marked `always`; groups left empty are dropped.
 * In each row the best value is highlighted (every player on it when tied), unless all are equal.
 *
 * @param {Game} game
 * @param {Participant[]} players  Column order, from `statColumns`.
 * @returns {StatGroup[]}
 */
export function statTable(game, players) {
  return STAT_GROUPS.map(({ title, rows }) => ({
    title,
    rows: rows.flatMap((row) => {
      const values = players.map((p) => row.value(p, game))
      if (!row.always && values.every((v) => !v)) return []
      const best =
        row.better === 'high'
          ? Math.max(...values)
          : row.better === 'low'
            ? Math.min(...values)
            : null
      const allEqual = values.every((v) => v === values[0])
      return [
        {
          label: row.label,
          cells: players.map((p, i) => ({
            text: row.text ? row.text(p, game) : number.format(values[i]),
            best: best !== null && !allEqual && values[i] === best,
          })),
        },
      ]
    }),
  })).filter((group) => group.rows.length > 0)
}
