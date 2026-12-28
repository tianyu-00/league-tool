import { useState } from 'react'
import AugmentIcon from '@/components/AugmentIcon.jsx'
import GameIcon from '@/components/GameIcon.jsx'
import GameStatsTable from '@/components/GameStatsTable.jsx'
import Panel from '@/components/Panel.jsx'
import { compact, kdaRatio } from '@/lib/format.js'
import { useAugmentRarities, useGameNames } from '@/lib/hooks.js'

/** @typedef {import('../../../main/services/post-game-service.js').BoardPlayer} BoardPlayer */

const VIEWS = [
  { id: 'stats', label: 'Stats' },
  { id: 'graphs', label: 'Graphs' },
  { id: 'full', label: 'Full stats' },
]

/** What the graphs can show, one at a time. `pick` reads the number off a player. */
const GRAPHS = [
  { id: 'damage', label: 'Damage to champions', pick: (/** @type {BoardPlayer} */ p) => p.damage },
  { id: 'taken', label: 'Damage taken', pick: (/** @type {BoardPlayer} */ p) => p.damageTaken },
  { id: 'healing', label: 'Healing', pick: (/** @type {BoardPlayer} */ p) => p.healing },
  { id: 'gold', label: 'Gold', pick: (/** @type {BoardPlayer} */ p) => p.gold },
  { id: 'cs', label: 'CS', pick: (/** @type {BoardPlayer} */ p) => p.cs },
  { id: 'kills', label: 'Kills', pick: (/** @type {BoardPlayer} */ p) => p.kills },
  { id: 'deaths', label: 'Deaths', pick: (/** @type {BoardPlayer} */ p) => p.deaths },
  { id: 'assists', label: 'Assists', pick: (/** @type {BoardPlayer} */ p) => p.assists },
  { id: 'vision', label: 'Vision score', pick: (/** @type {BoardPlayer} */ p) => p.vision },
]

const BAR = { mine: 'bg-series-you', theirs: 'bg-series-red' }

/** @param {BoardPlayer} p */
const playerName = (p) => (p.gameName ? p.gameName : p.kind === 'bot' ? 'Bot' : 'Hidden')

/** "Your team (blue side)" when the side is known. @param {BoardPlayer[]} board @param {string} team */
function teamLabel(board, team) {
  const side = board.find((p) => (p.team === 'mine') === (team === 'mine'))?.side
  const name = team === 'mine' ? 'Your team' : 'Enemy team'
  return side ? `${name} (${side} side)` : name
}

/**
 * @param {{ active: boolean, onClick: () => void, children: import('react').ReactNode }} props
 */
function Pill({ active, onClick, children }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-md px-3 py-1 text-xs font-medium focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none ${
        active ? 'bg-raised text-fg' : 'text-fg-muted hover:bg-raised/60 hover:text-fg-soft'
      }`}
    >
      {children}
    </button>
  )
}

/**
 * @param {{ player: BoardPlayer, champions: Record<number, string>, size?: string,
 *   onOpenPlayer?: (puuid: string) => void }} props
 *   onOpenPlayer: makes a named player (not you) a link to their history.
 */
function Who({ player, champions, size = 'size-8', onOpenPlayer }) {
  const canOpen = onOpenPlayer && player.puuid && player.gameName && !player.isMe
  return (
    <div className="flex min-w-0 items-center gap-2">
      <GameIcon
        kind="champion"
        id={player.championId}
        title={champions[player.championId]}
        className={size}
        rounded="rounded-full"
      />
      <div className="min-w-0">
        {canOpen ? (
          <button
            type="button"
            onClick={() => onOpenPlayer(/** @type {string} */ (player.puuid))}
            title={`${player.gameName} #${player.tagLine}`}
            className="block max-w-full truncate text-left text-sm text-fg-soft hover:text-accent hover:underline focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none"
          >
            {playerName(player)}
          </button>
        ) : (
          <div
            className={`truncate text-sm ${player.isMe ? 'font-semibold text-fg' : 'text-fg-soft'} ${
              player.gameName ? '' : 'text-fg-subtle italic'
            }`}
            title={player.gameName ? `${player.gameName} #${player.tagLine}` : undefined}
          >
            {playerName(player)}
          </div>
        )}
        <div className="text-[0.6875rem] text-fg-subtle">
          {champions[player.championId] ?? `Champion ${player.championId}`} · level {player.level}
        </div>
      </div>
    </div>
  )
}

/** Everyone's numbers, build and augments, your team first. @param {{ board: BoardPlayer[], mayhem: boolean, champions: Record<number, string>, onOpenPlayer?: (puuid: string) => void }} props */
function Stats({ board, mayhem, champions, onOpenPlayer }) {
  const rarities = useAugmentRarities()
  const augmentNames = useGameNames('augment')
  const heads = ['KDA', 'Damage', 'Taken', 'Healing', 'Gold', 'CS']
  return (
    <div className="-mx-1 overflow-x-auto px-1">
      <table className="w-full min-w-[46rem] border-collapse text-sm">
        <thead>
          <tr className="text-xs text-fg-subtle">
            <th className="py-1 text-left font-medium">Player</th>
            {heads.map((h) => (
              <th key={h} className="px-2 py-1 text-right font-medium">
                {h}
              </th>
            ))}
            <th className="px-2 py-1 text-left font-medium">Spells</th>
            <th className="px-2 py-1 text-left font-medium">Build</th>
            {mayhem && <th className="px-2 py-1 text-left font-medium">Augments</th>}
          </tr>
        </thead>
        {['mine', 'theirs'].map((team) => (
          <tbody key={team}>
            <tr>
              <th
                colSpan={heads.length + (mayhem ? 4 : 3)}
                className="pt-3 pb-1 text-left text-xs font-medium text-fg-subtle"
              >
                {teamLabel(board, team)}
              </th>
            </tr>
            {board
              .filter((p) => (p.team === 'mine') === (team === 'mine'))
              .map((p, i) => (
                <tr
                  key={`${team}-${i}`}
                  className={`border-t border-line/60 ${p.isMe ? 'bg-series-you/10' : ''}`}
                >
                  <td className="py-1.5 pr-2">
                    <Who player={p} champions={champions} onOpenPlayer={onOpenPlayer} />
                  </td>
                  <td className="px-2 text-right whitespace-nowrap tabular-nums">
                    {p.kills} / <span className="text-danger">{p.deaths}</span> / {p.assists}
                    <div className="text-[0.6875rem] text-fg-subtle">{kdaRatio(p)}</div>
                  </td>
                  <td className="px-2 text-right tabular-nums">{compact(p.damage)}</td>
                  <td className="px-2 text-right tabular-nums">{compact(p.damageTaken)}</td>
                  <td className="px-2 text-right tabular-nums">{compact(p.healing)}</td>
                  <td className="px-2 text-right tabular-nums">{compact(p.gold)}</td>
                  <td className="px-2 text-right tabular-nums">{p.cs}</td>
                  <td className="px-2">
                    <div className="flex gap-0.5">
                      {p.spells.map((id) => (
                        <GameIcon key={id} kind="summoner-spell" id={id} className="size-6" />
                      ))}
                    </div>
                  </td>
                  <td className="px-2">
                    <div className="flex gap-0.5">
                      {p.items.map((id, n) => (
                        <GameIcon key={`${id}-${n}`} kind="item" id={id} className="size-6" />
                      ))}
                    </div>
                  </td>
                  {mayhem && (
                    <td className="px-2">
                      <div className="flex gap-0.5">
                        {p.augments.map((id) => (
                          <AugmentIcon
                            key={id}
                            id={id}
                            rarity={rarities[id]}
                            name={augmentNames[id] || `Augment ${id}`}
                            className="size-6"
                          />
                        ))}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
          </tbody>
        ))}
      </table>
    </div>
  )
}

/** One stat as a bar per player, your team above the enemy team. @param {{ board: BoardPlayer[], champions: Record<number, string> }} props */
function Graphs({ board, champions }) {
  const options = GRAPHS.filter((g) => board.some((p) => g.pick(p) > 0))
  const [chosen, setChosen] = useState('damage')
  const graph = options.find((g) => g.id === chosen) ?? options[0]
  if (!graph) return null
  const top = Math.max(...board.map(graph.pick), 1)
  const rows = [
    board.filter((p) => p.team === 'mine'),
    board.filter((p) => p.team !== 'mine'),
  ].filter((team) => team.length > 0)
  return (
    <div>
      <div role="group" aria-label="Stat to graph" className="mb-3 flex flex-wrap gap-1.5">
        {options.map((g) => (
          <Pill key={g.id} active={g.id === graph.id} onClick={() => setChosen(g.id)}>
            {g.label}
          </Pill>
        ))}
      </div>
      <div className="space-y-3" role="list" aria-label={graph.label}>
        {rows.map((team, t) => (
          <div key={t} className={t > 0 ? 'border-t border-line pt-3' : ''}>
            {team.map((p, i) => {
              const value = graph.pick(p)
              return (
                <div
                  key={i}
                  role="listitem"
                  className="flex items-center gap-3 py-1"
                  aria-label={`${playerName(p)}, ${champions[p.championId] ?? ''}: ${value}`}
                >
                  <GameIcon
                    kind="champion"
                    id={p.championId}
                    title={`${playerName(p)} · ${champions[p.championId] ?? ''}`}
                    className={`size-8 ${p.isMe ? 'ring-2 ring-tier-gold' : ''}`}
                    rounded="rounded-full"
                  />
                  <div className="h-4 flex-1" aria-hidden="true">
                    <div
                      className={`h-full rounded-r ${BAR[p.team]}`}
                      style={{ width: `${(value / top) * 100}%`, minWidth: value > 0 ? 2 : 0 }}
                    />
                  </div>
                  <span className="w-14 text-sm font-semibold tabular-nums">
                    {value >= 1000 ? compact(value) : value}
                  </span>
                </div>
              )
            })}
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-4 text-xs text-fg-muted">
        {[
          ['bg-series-you', teamLabel(board, 'mine')],
          ['bg-series-red', teamLabel(board, 'theirs')],
        ].map(([colour, label]) => (
          <span key={label} className="flex items-center gap-1.5">
            <span className={`size-2.5 rounded-sm ${colour}`} aria-hidden="true" />
            {label}
          </span>
        ))}
      </div>
    </div>
  )
}

/**
 * Every stat the client has, in the same table the match history shows: the players side by side.
 *
 * @param {{ board: BoardPlayer[], win: boolean, puuid: string, champions: Record<number, string> }} props
 */
function Full({ board, win, puuid, champions }) {
  const game = {
    matchId: '',
    gameId: 0,
    queueId: 0,
    gameVersion: '',
    gameType: '',
    endedAt: 0,
    startedAt: 0,
    durationSec: 0,
    teams: [],
    participants: board.map((p) => ({
      puuid: p.puuid ?? '',
      gameName: p.gameName ?? '',
      tagLine: p.tagLine ?? '',
      championId: p.championId,
      champLevel: p.level,
      // Without a side from the client, your team is blue.
      teamId: p.side ? (p.side === 'blue' ? 100 : 200) : p.team === 'mine' ? 100 : 200,
      win: p.team === 'mine' ? win : !win,
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      cs: p.cs,
      gold: p.gold,
      damageToChampions: p.damage,
      visionScore: p.vision,
      largestMultiKill: p.multiKill,
      subteamId: null,
      position: null,
      items: p.items,
      spells: p.spells,
      augments: p.augments,
      runes: null,
      stats: p.stats,
      extra: p.extra,
    })),
  }
  return <GameStatsTable game={game} puuid={puuid} champions={champions} />
}

/**
 * All ten players of the finished game: a stats table (with items and augments) and graphs of one
 * stat at a time.
 *
 * @param {{ board: BoardPlayer[], mayhem: boolean, win: boolean, puuid: string,
 *   onOpenPlayer?: (puuid: string) => void }} props
 *   win: whether your team won. puuid: yours (your column is tinted). onOpenPlayer: opens a
 *   player's history from their name.
 */
export default function PlayersPanel({ board, mayhem, win, puuid, onOpenPlayer }) {
  const [view, setView] = useState('stats')
  const champions = useGameNames('champion')
  if (board.length === 0) return null
  return (
    <Panel title="Players">
      <div role="group" aria-label="View" className="mb-3 flex gap-1.5">
        {VIEWS.map((v) => (
          <Pill key={v.id} active={view === v.id} onClick={() => setView(v.id)}>
            {v.label}
          </Pill>
        ))}
      </div>
      {view === 'stats' && (
        <Stats board={board} mayhem={mayhem} champions={champions} onOpenPlayer={onOpenPlayer} />
      )}
      {view === 'graphs' && <Graphs board={board} champions={champions} />}
      {view === 'full' && <Full board={board} win={win} puuid={puuid} champions={champions} />}
    </Panel>
  )
}
