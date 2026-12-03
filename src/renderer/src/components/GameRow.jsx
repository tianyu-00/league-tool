import { useState } from 'react'
import GameIcon from '@/components/GameIcon.jsx'
import GameStatsTable from '@/components/GameStatsTable.jsx'
import ReplayControls from '@/components/ReplayControls.jsx'
import { ObjectiveIcon } from '@/components/icons.jsx'
import { compact, duration, kdaRatio, timeAgo } from '@/lib/format.js'
import { useAugmentRarities, useGameNames } from '@/lib/hooks.js'
import { isRemake, shares, teamOf } from '@/lib/stats.js'

/**
 * @typedef {import('./GameRow.types.js').Game} Game
 * @typedef {import('./GameRow.types.js').Participant} Participant
 */

const MULTI_KILLS = { 2: 'Double', 3: 'Triple', 4: 'Quadra', 5: 'Penta' }

/** @param {Game} game @param {Participant} me */
function outcome(game, me) {
  if (isRemake(game)) {
    return {
      label: 'Remake',
      text: 'text-fg-muted',
      row: 'border-line bg-surface',
      edge: 'bg-line-strong',
    }
  }
  return me.win
    ? { label: 'Victory', text: 'text-ok', row: 'border-ok/25 bg-ok/[0.06]', edge: 'bg-ok' }
    : {
        label: 'Defeat',
        text: 'text-danger',
        row: 'border-danger/25 bg-danger/[0.06]',
        edge: 'bg-danger',
      }
}

/** Border around an augment icon, in its rarity's colour. */
const RARITY_RING = {
  silver: 'ring-1 ring-rarity-silver',
  gold: 'ring-1 ring-rarity-gold',
  prismatic: 'ring-1 ring-rarity-prismatic',
}

const percent = (value) => (value === null ? '–' : `${Math.round(value * 100)}%`)

/**
 * One game from a player's point of view: a dense summary with both teams on the right (on wide
 * windows). Click the row to expand the full scoreboard; click a player name to open their
 * history.
 *
 * @param {{ game: Game, puuid: string, onOpenPlayer?: (puuid: string) => void }} props
 */
export default function GameRow({ game, puuid, onOpenPlayer }) {
  const [open, setOpen] = useState(false)
  const queues = useGameNames('queue')
  const champions = useGameNames('champion')
  const spells = useGameNames('summoner-spell')
  const items = useGameNames('item')
  const augments = useGameNames('augment')
  const rarities = useAugmentRarities()
  const runes = useGameNames('rune')

  const me = game.participants.find((p) => p.puuid === puuid)
  if (!me) return null
  const result = outcome(game, me)
  const minutes = Math.max(1, game.durationSec / 60)
  const queue = queues[game.queueId] ?? `Queue ${game.queueId}`
  const { killParticipation, damageShare } = shares(game, me)
  const multiKill = MULTI_KILLS[me.largestMultiKill]
  const toggle = () => setOpen((v) => !v)

  return (
    <li className={`relative overflow-hidden rounded-lg border ${result.row}`}>
      <span className={`absolute inset-y-0 left-0 w-1 ${result.edge}`} aria-hidden="true" />
      {/* The whole row toggles the scoreboard; player names inside are their own buttons. */}
      <div
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            toggle()
          }
        }}
        className="flex cursor-pointer items-center gap-4 py-2.5 pr-3 pl-4 hover:bg-raised/30 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none focus-visible:ring-inset"
      >
        <div className="relative shrink-0">
          <GameIcon
            kind="champion"
            id={me.championId}
            title={champions[me.championId]}
            className="size-12"
            rounded="rounded-lg"
          />
          <span className="absolute -right-1 -bottom-1 rounded bg-canvas px-1 text-[0.625rem] leading-4 text-fg-soft tabular-nums">
            {me.champLevel}
          </span>
        </div>

        <div className="flex shrink-0 gap-1">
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
            // Always six slots (the most a game gives), two rows as tall as the summoner spells;
            // augments not picked show as empty slots.
            <div className="ml-1 grid grid-flow-col grid-rows-2 gap-1">
              {Array.from({ length: 6 }, (_, i) => me.augments[i] ?? 0).map((id, i) => (
                <GameIcon
                  key={i}
                  kind="augment"
                  id={id}
                  title={augments[id]}
                  className={`size-5 ${RARITY_RING[rarities[id]] ?? ''}`}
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

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
            {/* Wraps between the score and the ratio only, never inside either. */}
            <p className="text-base font-semibold tabular-nums">
              <span className="mr-2 whitespace-nowrap">
                {me.kills} <span className="text-fg-subtle">/</span>{' '}
                <span className="text-danger">{me.deaths}</span>{' '}
                <span className="text-fg-subtle">/</span> {me.assists}
              </span>
              <span className="inline-block text-xs font-normal whitespace-nowrap text-fg-muted">
                {kdaRatio(me)} · {percent(killParticipation)} KP
              </span>
            </p>
            <p className="text-xs text-fg-muted tabular-nums">
              <span className="text-sm font-semibold text-fg-soft">{percent(damageShare)}</span> dmg
              · {compact(me.damageToChampions)} · {me.cs} CS ({(me.cs / minutes).toFixed(1)})
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <div className="flex items-center gap-0.5">
              {me.items.map((id, i) => (
                <GameIcon
                  key={i}
                  kind="item"
                  id={id}
                  title={id ? items[id] : undefined}
                  className={i === 6 ? 'ml-1 size-5' : 'size-5'}
                />
              ))}
            </div>
            {multiKill && (
              <span className="rounded bg-danger/20 px-1.5 py-0.5 text-[0.6875rem] font-medium text-danger">
                {multiKill} kill
              </span>
            )}
          </div>
          {/* Wraps between the parts only, never inside "22 hours ago". */}
          <p className="text-xs text-fg-subtle">
            <span className={`font-semibold ${result.text}`}>{result.label}</span> ·{' '}
            <span className="whitespace-nowrap">{queue}</span> ·{' '}
            <span className="whitespace-nowrap">{duration(game.durationSec)}</span> ·{' '}
            <span className="whitespace-nowrap">{timeAgo(game.startedAt)}</span>
          </p>
        </div>

        <Teams game={game} me={me} champions={champions} onOpenPlayer={onOpenPlayer} />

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
      </div>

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
 * Both teams' players in two columns (hidden when the games column is narrow).
 *
 * @param {{ game: Game, me: Participant, champions: Record<number, string>,
 *   onOpenPlayer?: (puuid: string) => void }} props
 */
function Teams({ game, me, champions, onOpenPlayer }) {
  const teamIds = [...new Set(game.participants.map((p) => p.teamId))].sort()
  const myTeam = new Set(teamOf(game, me).map((p) => p.puuid))
  return (
    // Shown from 39rem: below that the stats column could not fit the item row beside them.
    <div className="hidden shrink-0 grid-cols-2 gap-x-3 @[39rem]:grid @4xl:gap-x-4">
      {teamIds.slice(0, 2).map((teamId) => (
        <ul key={teamId} className="w-24 space-y-0.5 @3xl:w-28 @4xl:w-36">
          {game.participants
            .filter((p) => p.teamId === teamId)
            .slice(0, 8)
            .map((p, i) => {
              const self = p.puuid === me.puuid
              const name = p.gameName || champions[p.championId] || '—'
              const canOpen = onOpenPlayer && p.puuid && p.gameName && !self
              return (
                <li
                  key={p.puuid || i}
                  className="flex min-w-0 items-center gap-1.5 text-xs leading-4"
                >
                  <GameIcon
                    kind="champion"
                    id={p.championId}
                    title={champions[p.championId]}
                    className="size-4"
                    rounded="rounded-sm"
                  />
                  {canOpen ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onOpenPlayer(p.puuid)
                      }}
                      title={`${p.gameName}#${p.tagLine}`}
                      className={`truncate text-left hover:text-accent hover:underline focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none ${myTeam.has(p.puuid) ? 'text-fg-soft' : 'text-fg-muted'}`}
                    >
                      {name}
                    </button>
                  ) : (
                    <span
                      className={`truncate ${self ? 'font-semibold text-fg' : 'text-fg-muted'}`}
                    >
                      {name}
                    </span>
                  )}
                </li>
              )
            })}
        </ul>
      ))}
    </div>
  )
}

/**
 * A game's detail, opened from its row: the teams ("Overview") or every player's stats ("Details").
 *
 * @param {{ game: Game, puuid: string, onOpenPlayer?: (puuid: string) => void,
 *   names: { champions: Record<number, string>, items: Record<number, string> } }} props
 */
function GameDetail({ game, puuid, onOpenPlayer, names }) {
  const [tab, setTab] = useState(/** @type {'overview' | 'details'} */ ('overview'))
  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'details', label: 'Details' },
  ]
  return (
    <div className="space-y-4 border-t border-line bg-canvas/40 px-4 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Game detail" className="flex gap-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(/** @type {any} */ (t.id))}
              className={`h-7 rounded-md px-3 text-xs font-medium focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none ${
                tab === t.id
                  ? 'bg-raised text-fg'
                  : 'text-fg-muted hover:bg-raised/60 hover:text-fg'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <ReplayControls game={game} />
      </div>
      {tab === 'overview' ? (
        <TeamTables game={game} puuid={puuid} onOpenPlayer={onOpenPlayer} names={names} />
      ) : (
        <GameStatsTable game={game} puuid={puuid} champions={names.champions} />
      )}
    </div>
  )
}

/**
 * Both teams' tables: player, KDA, damage, gold, CS and items.
 *
 * @param {{ game: Game, puuid: string, onOpenPlayer?: (puuid: string) => void,
 *   names: { champions: Record<number, string>, items: Record<number, string> } }} props
 */
function TeamTables({ game, puuid, onOpenPlayer, names }) {
  const teamIds = [...new Set(game.participants.map((p) => p.teamId))].sort()
  const maxDamage = Math.max(1, ...game.participants.map((p) => p.damageToChampions))
  return (
    <div className="space-y-4">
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
              {team && <Objectives objectives={team.objectives} />}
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

/** Objectives shown in the game detail, in map order; the rotating ones only when taken. */
const OBJECTIVES = [
  { key: 'tower', label: 'Towers', always: true },
  { key: 'inhibitor', label: 'Inhibitors', always: false },
  { key: 'horde', label: 'Voidgrubs', always: false },
  { key: 'riftHerald', label: 'Rift Herald', always: false },
  { key: 'dragon', label: 'Dragons', always: true },
  { key: 'baron', label: 'Baron', always: true },
  { key: 'atakhan', label: 'Atakhan', always: false },
]

/** @param {{ objectives: Record<string, number> }} props */
function Objectives({ objectives }) {
  // Modes without objectives (e.g. Arena) report none at all.
  if (objectives.tower === undefined && objectives.dragon === undefined) return null
  const shown = OBJECTIVES.filter(({ key, always }) => always || (objectives[key] ?? 0) > 0)
  return (
    <span className="ml-3 inline-flex items-center gap-2.5 align-middle text-fg-muted tabular-nums">
      {shown.map(({ key, label }) => (
        <span
          key={key}
          title={`${label}: ${objectives[key] ?? 0}`}
          className="inline-flex items-center gap-1"
        >
          <ObjectiveIcon kind={key} />
          <span className="sr-only">{label}</span>
          {objectives[key] ?? 0}
        </span>
      ))}
    </span>
  )
}
