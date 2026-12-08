import GameIcon from '@/components/GameIcon.jsx'
import { useState } from 'react'
import { extraGroups, statColumns, statTable } from '@/lib/game-stats.js'

/**
 * @typedef {import('./GameRow.types.js').Game} Game
 */

/**
 * Every player's detailed stats side by side: one column per player (grouped by side), one row
 * per stat. The best value in each row is highlighted; rows where nobody scored are left out.
 * Scrolls sideways when the window is too narrow (e.g. Arena's 16 players).
 *
 * @param {{ game: Game, puuid: string, champions: Record<number, string> }} props
 *   puuid: the player whose history this is; their column is tinted.
 */
export default function GameStatsTable({ game, puuid, champions }) {
  const players = statColumns(game)
  const groups = [...statTable(game, players), ...extraGroups(players)]
  // The sections folded away: the "More" ones start folded (they are long).
  const [folded, setFolded] = useState(/** @type {Record<string, boolean>} */ ({}))
  const isFolded = (/** @type {{ title: string, more?: boolean }} */ g) =>
    folded[g.title] ?? !!g.more
  const teamOf = (p) => p.subteamId ?? p.teamId
  // Where a new team's columns start.
  const startsTeam = players.map((p, i) => i > 0 && teamOf(p) !== teamOf(players[i - 1]))
  // One header cell per team over its players: side (or Arena team) and result.
  const teams = []
  players.forEach((p, i) => {
    if (i === 0 || startsTeam[i]) teams.push({ first: p, size: 0 })
    teams[teams.length - 1].size++
  })
  const teamLabel = (p) =>
    p.subteamId
      ? `Team ${p.subteamId}`
      : p.teamId === 100
        ? 'Blue side'
        : p.teamId === 200
          ? 'Red side'
          : `Team ${p.teamId}`
  const columnClass = (i) => (players[i].puuid === puuid ? 'bg-raised/60' : '')

  return (
    <div className="overflow-x-auto">
      {/* Fixed layout: every player column gets the same width, so teams line up evenly. The
          minimum width keeps each column wide enough for six-digit numbers (Arena has 16). */}
      <table
        className="w-full table-fixed text-xs tabular-nums"
        style={{ minWidth: `${10 + players.length * 3.5}rem` }}
      >
        <colgroup>
          <col className="w-40" />
          {players.map((p, i) => (
            <col key={p.puuid || i} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th className="w-40" />
            {teams.map(({ first, size }, t) => (
              <th
                key={t}
                scope="colgroup"
                colSpan={size}
                className="pb-2 text-center text-[0.6875rem] font-medium"
              >
                <span className={first.win ? 'text-ok' : 'text-danger'}>
                  {first.win ? 'Victory' : 'Defeat'}
                </span>
                <span className="text-fg-subtle"> · {teamLabel(first)}</span>
                {/* A bar in the result colour over the team's columns; neighbouring teams' bars
                    meet, so the colour change marks where the next team starts. */}
                <span
                  aria-hidden="true"
                  className={`mt-1 block h-0.5 ${first.win ? 'bg-ok/70' : 'bg-danger/70'}`}
                />
              </th>
            ))}
          </tr>
          <tr>
            <th />
            {players.map((p, i) => {
              const name = p.gameName || champions[p.championId] || 'Unknown'
              return (
                <th
                  key={p.puuid || i}
                  scope="col"
                  className={`px-1 pb-2 font-normal ${columnClass(i)}`}
                  title={p.gameName ? `${p.gameName}#${p.tagLine}` : name}
                >
                  <GameIcon
                    kind="champion"
                    id={p.championId}
                    title={champions[p.championId]}
                    className="mx-auto size-7"
                    rounded="rounded-full"
                  />
                  <span className="sr-only">{name}</span>
                </th>
              )
            })}
          </tr>
        </thead>
        {groups.map((group) => (
          <tbody key={group.title}>
            <tr>
              <th
                scope="rowgroup"
                colSpan={players.length + 1}
                className="pt-3 pb-1 text-left text-[0.6875rem] font-semibold tracking-wide text-fg-subtle uppercase"
              >
                <button
                  type="button"
                  aria-expanded={!isFolded(group)}
                  onClick={() => setFolded((now) => ({ ...now, [group.title]: !isFolded(group) }))}
                  className="flex items-center gap-1.5 uppercase hover:text-fg-soft focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                >
                  <span aria-hidden="true">{isFolded(group) ? '▸' : '▾'}</span>
                  {group.title}
                </button>
              </th>
            </tr>
            {(isFolded(group) ? [] : group.rows).map((row) => (
              <tr key={row.label} className="border-t border-line/60 hover:bg-raised/40">
                <th scope="row" className="py-1 pr-3 text-left font-normal text-fg-muted">
                  {row.label}
                </th>
                {row.cells.map((cell, i) => (
                  <td
                    key={i}
                    className={`px-1 py-1 text-center ${columnClass(i)} ${
                      cell.best ? 'font-semibold text-accent' : 'text-fg-soft'
                    }`}
                  >
                    {cell.text}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  )
}
