import { useState } from 'react'
import GameIcon from '@/components/GameIcon.jsx'
import { compact, duration, kdaRatio, timeAgo } from '@/lib/format.js'
import { useGameNames } from '@/lib/hooks.js'

// Games shorter than this ended in a remake; their result does not count.
const REMAKE_SECONDS = 240

/**
 * @typedef {import('./GameRow.types.js').Game} Game
 * @typedef {import('./GameRow.types.js').Participant} Participant
 */

/** @param {Game} game @param {Participant} me */
function outcome(game, me) {
  if (game.durationSec < REMAKE_SECONDS)
    return { label: 'Remake', tone: 'text-fg-muted', edge: 'border-l-line-strong' }
  return me.win
    ? { label: 'Victory', tone: 'text-ok', edge: 'border-l-ok' }
    : { label: 'Defeat', tone: 'text-danger', edge: 'border-l-danger' }
}

/**
 * One game from a player's point of view. Click to expand the full scoreboard.
 *
 * @param {{
 *   game: Game,
 *   puuid: string,
 *   onOpenPlayer?: (puuid: string) => void,
 * }} props
 */
export default function GameRow({ game, puuid, onOpenPlayer }) {
  const [open, setOpen] = useState(false)
  const queues = useGameNames('queue')
  const champions = useGameNames('champion')
  const spells = useGameNames('summoner-spell')
  const items = useGameNames('item')
  const augments = useGameNames('augment')
  const runes = useGameNames('rune')

  const me = game.participants.find((p) => p.puuid === puuid)
  if (!me) return null
  const result = outcome(game, me)
  const minutes = Math.max(1, game.durationSec / 60)
  const queue = queues[game.queueId] ?? `Queue ${game.queueId}`

  return (
    <li
      className={`overflow-hidden rounded-lg border border-l-4 border-line bg-surface ${result.edge}`}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full flex-wrap items-center justify-between gap-x-5 gap-y-3 px-4 py-3 text-left hover:bg-raised/40 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none focus-visible:ring-inset"
      >
        <div className="w-28 shrink-0">
          <p className={`text-sm font-semibold ${result.tone}`}>{result.label}</p>
          <p className="truncate text-xs text-fg-muted" title={queue}>
            {queue}
          </p>
          <p className="text-xs text-fg-subtle tabular-nums">
            {duration(game.durationSec)} · {timeAgo(game.startedAt)}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className="relative">
            <GameIcon
              kind="champion"
              id={me.championId}
              title={champions[me.championId]}
              className="size-11"
              rounded="rounded-lg"
            />
            <span className="absolute -right-1 -bottom-1 rounded bg-canvas px-1 text-[0.625rem] leading-4 text-fg-soft tabular-nums">
              {me.champLevel}
            </span>
          </div>
          <div className="grid gap-1">
            {me.spells.map((id, i) => (
              <GameIcon
                key={i}
                kind="summoner-spell"
                id={id}
                title={id ? spells[id] : undefined}
                className="size-5"
              />
            ))}
          </div>
          {me.augments.length > 0 ? (
            <div className="grid grid-cols-2 gap-1">
              {me.augments.slice(0, 4).map((id) => (
                <GameIcon
                  key={id}
                  kind="augment"
                  id={id}
                  title={augments[id]}
                  className="size-5"
                  rounded="rounded-full"
                />
              ))}
            </div>
          ) : (
            me.runes && (
              <div className="grid gap-1">
                <GameIcon
                  kind="rune"
                  id={me.runes.keystone}
                  title={me.runes.keystone ? runes[me.runes.keystone] : undefined}
                  className="size-5"
                  rounded="rounded-full"
                />
                <GameIcon
                  kind="rune-style"
                  id={me.runes.subStyle}
                  className="size-5 p-0.5"
                  rounded="rounded-full"
                />
              </div>
            )
          )}
        </div>

        <div className="w-24 shrink-0">
          <p className="text-sm font-semibold tabular-nums">
            {me.kills} <span className="text-fg-subtle">/</span>{' '}
            <span className="text-danger">{me.deaths}</span>{' '}
            <span className="text-fg-subtle">/</span> {me.assists}
          </p>
          <p className="text-xs text-fg-muted tabular-nums">{kdaRatio(me)} KDA</p>
          <p className="text-xs text-fg-subtle tabular-nums">
            {me.cs} CS ({(me.cs / minutes).toFixed(1)})
          </p>
        </div>

        {/* Extra stats on wide windows. */}
        <dl className="hidden w-32 shrink-0 text-xs tabular-nums lg:block">
          <div className="flex justify-between gap-2">
            <dt className="text-fg-subtle">Damage</dt>
            <dd className="text-fg-soft">{compact(me.damageToChampions)}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-fg-subtle">Gold</dt>
            <dd className="text-fg-soft">{compact(me.gold)}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-fg-subtle">Vision</dt>
            <dd className="text-fg-soft">{me.visionScore}</dd>
          </div>
        </dl>

        <div className="flex min-w-0 items-center gap-1">
          {me.items.map((id, i) => (
            <GameIcon
              key={i}
              kind="item"
              id={id}
              title={id ? items[id] : undefined}
              className={i === 6 ? 'ml-1 size-6' : 'size-6'}
            />
          ))}
        </div>

        <svg
          viewBox="0 0 24 24"
          className={`size-4 shrink-0 text-fg-subtle transition-transform ${open ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <GameDetail
          game={game}
          puuid={puuid}
          onOpenPlayer={onOpenPlayer}
          names={{ champions, items }}
        />
      )}
    </li>
  )
}

/**
 * Both teams of a game.
 *
 * @param {{ game: Game, puuid: string, onOpenPlayer?: (puuid: string) => void,
 *   names: { champions: Record<number, string>, items: Record<number, string> } }} props
 */
function GameDetail({ game, puuid, onOpenPlayer, names }) {
  const teamIds = [...new Set(game.participants.map((p) => p.teamId))].sort()
  const maxDamage = Math.max(1, ...game.participants.map((p) => p.damageToChampions))
  return (
    <div className="space-y-4 border-t border-line bg-canvas/40 px-4 py-4">
      {teamIds.map((teamId) => {
        const team = game.teams.find((t) => t.teamId === teamId)
        const players = game.participants.filter((p) => p.teamId === teamId)
        const won = team ? team.win : players[0]?.win
        return (
          <table key={teamId} className="w-full table-fixed text-xs">
            <caption className="mb-2 text-left text-xs">
              <span className={`font-semibold ${won ? 'text-ok' : 'text-danger'}`}>
                {won ? 'Victory' : 'Defeat'}
              </span>
              <span className="text-fg-subtle">
                {' '}
                · {teamId === 100 ? 'Blue side' : teamId === 200 ? 'Red side' : `Team ${teamId}`}
              </span>
              {team &&
                (team.objectives.tower !== undefined || team.objectives.dragon !== undefined) && (
                  <span className="text-fg-subtle tabular-nums">
                    {' '}
                    · {team.objectives.tower ?? 0} towers · {team.objectives.dragon ?? 0} dragons ·{' '}
                    {team.objectives.baron ?? 0} barons
                  </span>
                )}
            </caption>
            {/* Fixed column widths so both teams' tables line up. */}
            <thead className="text-left text-[0.6875rem] text-fg-subtle">
              <tr>
                <th className="w-[28%] pb-1 font-medium">Player</th>
                <th className="w-[11%] pb-1 font-medium">KDA</th>
                <th className="w-[19%] pb-1 font-medium">Damage</th>
                <th className="w-[8%] pb-1 font-medium">Gold</th>
                <th className="w-[7%] pb-1 font-medium">CS</th>
                <th className="w-[27%] pb-1 font-medium">Items</th>
              </tr>
            </thead>
            <tbody>
              {players.map((p) => {
                const isFocus = p.puuid === puuid
                const name = p.gameName || names.champions[p.championId] || 'Unknown'
                return (
                  <tr
                    key={p.puuid || `${p.teamId}-${p.championId}`}
                    className={isFocus ? 'bg-raised/60' : ''}
                  >
                    <td className="py-1 pr-3">
                      <div className="flex min-w-0 items-center gap-2">
                        <GameIcon
                          kind="champion"
                          id={p.championId}
                          title={names.champions[p.championId]}
                          className="size-7"
                          rounded="rounded-md"
                        />
                        {onOpenPlayer && p.puuid && !isFocus && p.gameName ? (
                          <button
                            type="button"
                            onClick={() => onOpenPlayer(p.puuid)}
                            className="max-w-40 truncate text-left text-fg-soft hover:text-accent hover:underline focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                            title={`${p.gameName}#${p.tagLine}`}
                          >
                            {name}
                          </button>
                        ) : (
                          <span
                            className={`max-w-40 truncate ${isFocus ? 'font-semibold text-fg' : 'text-fg-soft'}`}
                            title={p.gameName ? `${p.gameName}#${p.tagLine}` : undefined}
                          >
                            {name}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-1 pr-3 whitespace-nowrap tabular-nums">
                      {p.kills}/{p.deaths}/{p.assists}
                    </td>
                    <td className="py-1 pr-3">
                      <div className="flex items-center gap-2 tabular-nums">
                        <span className="w-10">{compact(p.damageToChampions)}</span>
                        <span className="h-1.5 w-16 overflow-hidden rounded-full bg-raised">
                          <span
                            className="block h-full rounded-full bg-accent/70"
                            style={{ width: `${(p.damageToChampions / maxDamage) * 100}%` }}
                          />
                        </span>
                      </div>
                    </td>
                    <td className="py-1 pr-3 tabular-nums">{compact(p.gold)}</td>
                    <td className="py-1 pr-3 tabular-nums">{p.cs}</td>
                    <td className="py-1">
                      <div className="flex gap-0.5">
                        {p.items.map((id, i) => (
                          <GameIcon
                            key={i}
                            kind="item"
                            id={id}
                            title={id ? names.items[id] : undefined}
                            className="size-5"
                          />
                        ))}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )
      })}
    </div>
  )
}
