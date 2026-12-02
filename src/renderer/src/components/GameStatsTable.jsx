import GameIcon from '@/components/GameIcon.jsx'
import { statColumns, statTable } from '@/lib/game-stats.js'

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
  const groups = statTable(game, players)
  const teamOf = (p) => p.subteamId ?? p.teamId
  // A gap before each player who starts a new team.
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
  // An empty column before each team (after the labels and between teams). A divider line would
  // sit on the tinted column's edge when the player is first on their team, and read as a
  // one-sided border.
  /** @param {'th' | 'td'} Cell */
  const gap = (Cell, key) => <Cell key={key} aria-hidden="true" className="w-3 min-w-3 p-0" />
  /** Each player's cell, with the gap before each team. */
  const withGaps = (cells, Cell) =>
    cells.flatMap((cell, i) => (i === 0 || startsTeam[i] ? [gap(Cell, `gap-${i}`), cell] : [cell]))

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[44rem] text-xs tabular-nums">
        <thead>
          <tr>
            <th className="w-40" />
            {teams.flatMap(({ first, size }, t) => [
              gap('th', `gap-${t}`),
              <th
                key={t}
                scope="colgroup"
                colSpan={size}
                className="pb-1 text-center text-[0.6875rem] font-medium"
              >
                <span className={first.win ? 'text-ok' : 'text-danger'}>
                  {first.win ? 'Victory' : 'Defeat'}
                </span>
                <span className="text-fg-subtle"> · {teamLabel(first)}</span>
              </th>,
            ])}
          </tr>
          <tr>
            <th />
            {withGaps(
              players.map((p, i) => {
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
              }),
              'th',
            )}
          </tr>
        </thead>
        {groups.map((group) => (
          <tbody key={group.title}>
            <tr>
              <th
                scope="rowgroup"
                colSpan={players.length + teams.length + 1}
                className="pt-3 pb-1 text-left text-[0.6875rem] font-semibold tracking-wide text-fg-subtle uppercase"
              >
                {group.title}
              </th>
            </tr>
            {group.rows.map((row) => (
              <tr key={row.label} className="hover:bg-raised/40">
                <th
                  scope="row"
                  className="border-t border-line/60 py-1 pr-3 text-left font-normal text-fg-muted"
                >
                  {row.label}
                </th>
                {withGaps(
                  row.cells.map((cell, i) => (
                    <td
                      key={i}
                      className={`border-t border-line/60 px-1 py-1 text-center ${columnClass(i)} ${
                        cell.best ? 'font-semibold text-accent' : 'text-fg-soft'
                      }`}
                    >
                      {cell.text}
                    </td>
                  )),
                  'td',
                )}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  )
}
