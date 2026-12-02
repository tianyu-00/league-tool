import GameIcon from '@/components/GameIcon.jsx'
import { useGameNames } from '@/lib/hooks.js'
import { computeOverview, recentPlayers } from '@/lib/stats.js'

/**
 * @typedef {import('./GameRow.types.js').Game} Game
 */

const percent = (value) => (value === null ? '–' : `${Math.round(value * 100)}%`)

/** The panels describe only the most recent games, however many have been loaded. */
const TRACKED_GAMES = 20

/**
 * Queues offered in the filter even before any of their games are loaded: ranked first, then
 * normal modes, then rotating modes. Names come from the client, in its language.
 */
const COMMON_QUEUES = [420, 440, 400, 430, 480, 490, 450, 2400, 1700, 900, 1900]

/**
 * Left column of the Match history page: a queue filter and statistics over the player's last
 * 20 games (of the selected queue). The page loads the filtered games from Riot; the statistics
 * are computed from them here.
 * Every panel stays visible, with a short note when it has nothing to show.
 *
 * @param {{
 *   games: Game[],
 *   puuid: string,
 *   queueFilter: number | null,
 *   onQueueFilter: (queueId: number | null) => void,
 *   onOpenPlayer: (puuid: string) => void,
 * }} props
 */
export default function HistorySidebar({ games, puuid, queueFilter, onQueueFilter, onOpenPlayer }) {
  const queues = useGameNames('queue')
  const champions = useGameNames('champion')
  const shown = games.slice(0, TRACKED_GAMES)
  const o = computeOverview(shown, puuid)
  const { teammates, opponents } = recentPlayers(shown, puuid)
  // Common queues, then any other queue the loaded games (or the current filter) use.
  const queueIds = [
    ...new Set([
      ...COMMON_QUEUES,
      ...games.map((g) => g.queueId),
      ...(queueFilter === null ? [] : [queueFilter]),
    ]),
  ].filter((id) => id > 0)

  return (
    <aside className="space-y-4">
      <Panel title="Queue">
        <label htmlFor="queue-filter" className="sr-only">
          Queue
        </label>
        <select
          id="queue-filter"
          value={queueFilter ?? ''}
          onChange={(e) => onQueueFilter(e.target.value === '' ? null : Number(e.target.value))}
          className="h-9 w-full rounded-md border border-line-strong bg-raised px-3 text-sm text-fg focus:border-accent focus:ring-1 focus:ring-accent focus:outline-none"
        >
          <option value="">All queues</option>
          {queueIds.map((id) => (
            <option key={id} value={id}>
              {queues[id] ?? `Queue ${id}`}
            </option>
          ))}
        </select>
      </Panel>

      <Panel
        title="Overview"
        note={`Last ${shown.length} ${shown.length === 1 ? 'game' : 'games'}`}
      >
        {o.games === 0 ? (
          <Empty>No games to summarise yet.</Empty>
        ) : (
          <dl className="space-y-1.5 text-sm">
            <Stat label="Wins / losses">
              <span className="text-ok">{o.wins}W</span>{' '}
              <span className="text-danger">{o.losses}L</span>{' '}
              <span className="text-fg-muted">({percent(o.winRate)})</span>
              {o.streak && o.streak.count >= 2 && (
                <span
                  className={`ml-2 rounded px-1.5 py-0.5 text-[0.6875rem] font-medium ${o.streak.kind === 'win' ? 'bg-ok/15 text-ok' : 'bg-danger/15 text-danger'}`}
                >
                  {o.streak.count} {o.streak.kind === 'win' ? 'win' : 'loss'} streak
                </span>
              )}
            </Stat>
            <Stat label="Average KDA">
              {o.kda === Infinity ? 'Perfect' : o.kda === null ? '–' : o.kda.toFixed(2)}
            </Stat>
            <Stat label="Kill participation">{percent(o.killParticipation)}</Stat>
            <Stat label="Damage share">{percent(o.damageShare)}</Stat>
            <Stat label="CS per minute">{o.csPerMinute?.toFixed(1) ?? '–'}</Stat>
            {o.sides.blue + o.sides.red > 0 && (
              <Stat label="Side">
                <span className="inline-flex items-center gap-1">
                  <span className="size-2 rounded-full bg-accent" /> {o.sides.blue}
                </span>{' '}
                <span className="ml-2 inline-flex items-center gap-1">
                  <span className="size-2 rounded-full bg-danger" /> {o.sides.red}
                </span>
              </Stat>
            )}
          </dl>
        )}
      </Panel>

      <Panel title="Champions">
        {o.champions.length === 0 ? (
          <Empty>No champions played yet.</Empty>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {o.champions.map((c) => (
              <li
                key={c.championId}
                className="relative"
                title={`${champions[c.championId] ?? ''} · ${c.wins}W ${c.games - c.wins}L`}
              >
                <GameIcon
                  kind="champion"
                  id={c.championId}
                  className="size-9"
                  rounded="rounded-md"
                />
                {c.games > 1 && (
                  <span className="absolute -right-1 -bottom-1 rounded bg-canvas px-1 text-[0.625rem] leading-4 text-fg-soft tabular-nums">
                    {c.games}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <PlayerList
        title="Played with"
        players={teammates}
        empty="Nobody you played with more than once."
        onOpenPlayer={onOpenPlayer}
      />
      <PlayerList
        title="Played against"
        players={opponents}
        empty="Nobody you played against more than once."
        onOpenPlayer={onOpenPlayer}
      />
    </aside>
  )
}

function Panel({ title, note, children }) {
  return (
    <section className="space-y-3 rounded-lg border border-line bg-surface p-4">
      <h2 className="flex items-baseline justify-between text-xs font-medium tracking-wide text-fg-subtle uppercase">
        {title}
        {note && <span className="tracking-normal normal-case">{note}</span>}
      </h2>
      {children}
    </section>
  )
}

function Empty({ children }) {
  return <p className="text-sm text-fg-subtle">{children}</p>
}

function Stat({ label, children }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-fg-subtle">{label}</dt>
      <dd className="text-right text-fg tabular-nums">{children}</dd>
    </div>
  )
}

/**
 * @param {{ title: string, players: { puuid: string, gameName: string, tagLine: string,
 *   games: number, wins: number }[], empty: string, onOpenPlayer: (puuid: string) => void }} props
 */
function PlayerList({ title, players, empty, onOpenPlayer }) {
  return (
    <Panel title={title}>
      {players.length === 0 ? (
        <Empty>{empty}</Empty>
      ) : (
        <ul className="space-y-1.5 text-sm">
          {players.map((p) => (
            <li key={p.puuid} className="flex items-baseline justify-between gap-3">
              <button
                type="button"
                onClick={() => onOpenPlayer(p.puuid)}
                className="min-w-0 truncate text-left text-fg-soft hover:text-accent hover:underline focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none"
                title={`${p.gameName}#${p.tagLine}`}
              >
                {p.gameName}
                <span className="text-fg-subtle">#{p.tagLine}</span>
              </button>
              <span className="shrink-0 text-xs text-fg-muted tabular-nums">
                {p.wins}W {p.games - p.wins}L
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
