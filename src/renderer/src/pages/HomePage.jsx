import { useEffect, useState } from 'react'
import GameRow from '@/components/GameRow.jsx'
import PlayerCard from '@/components/PlayerCard.jsx'
import { phaseLabel, phaseTone } from '@/lib/gameflow.js'
import { useSgpStatus } from '@/lib/hooks.js'

const TONES = {
  idle: { dot: 'bg-fg-faint', text: 'text-fg-muted' },
  active: { dot: 'bg-accent', text: 'text-fg' },
  waiting: { dot: 'bg-warn animate-pulse', text: 'text-fg' },
  playing: { dot: 'bg-ok', text: 'text-fg' },
  after: { dot: 'bg-fg-subtle', text: 'text-fg-soft' },
}

/**
 * @param {{
 *   status: 'disconnected' | 'connecting' | 'connected',
 *   summoner: { gameName: string, tagLine: string, summonerLevel: number,
 *     profileIconId: number, puuid: string } | null,
 *   phase: string | null,
 *   ranked: import('@/components/PlayerCard.jsx').CardRanked | null,
 *   onOpenHistory: (puuid?: string) => void,
 * }} props
 */
export default function HomePage({ status, summoner, phase, ranked, onOpenHistory }) {
  const { status: sgp } = useSgpStatus()
  const player = summoner && {
    gameName: summoner.gameName,
    tagLine: summoner.tagLine,
    level: summoner.summonerLevel,
    profileIconId: summoner.profileIconId,
  }

  return (
    <section className="mx-auto w-full max-w-[100rem] space-y-8 p-8">
      <h1 className="text-2xl font-semibold">Home</h1>

      {status !== 'connected' ? (
        <div className="rounded-lg border border-dashed border-line-strong p-8 text-center text-fg-muted">
          {status === 'connecting'
            ? 'Connecting to the League client…'
            : 'Start the League client to see your account and game status here.'}
        </div>
      ) : (
        <>
          <PlayerCard
            player={player}
            ranked={ranked}
            region={sgp.region}
            aside={<PhasePill phase={phase} />}
          />
          <RecentGames
            puuid={summoner?.puuid ?? null}
            ready={sgp.state === 'ok'}
            sgpError={sgp.state === 'error' ? sgp.error : null}
            onOpenHistory={onOpenHistory}
          />
        </>
      )}
    </section>
  )
}

const RECENT_COUNT = 5

/**
 * The player's last few games. Expand one to see both teams; clicking a player there, or "See all",
 * opens the Match history page.
 *
 * @param {{ puuid: string | null, ready: boolean, sgpError: string | null,
 *   onOpenHistory: (puuid?: string) => void }} props
 */
function RecentGames({ puuid, ready, sgpError, onOpenHistory }) {
  const [games, setGames] = useState(/** @type {any[] | null} */ (null))
  const [error, setError] = useState(/** @type {string | null} */ (null))

  useEffect(() => {
    if (!puuid || !ready) return
    let active = true
    window.api.getMatchHistory({ puuid, start: 0, count: RECENT_COUNT }).then((result) => {
      if (!active) return
      setError(result.ok ? null : result.error.message)
      if (result.ok) setGames(result.games)
    })
    return () => {
      active = false
    }
  }, [puuid, ready])

  return (
    <section className="@container space-y-3" aria-labelledby="recent-games">
      <div className="flex items-baseline justify-between">
        <h2
          id="recent-games"
          className="text-xs font-medium tracking-wide text-fg-subtle uppercase"
        >
          Recent games
        </h2>
        <button
          type="button"
          onClick={() => onOpenHistory()}
          className="text-xs font-medium text-accent hover:underline focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
        >
          See all
        </button>
      </div>
      {sgpError || error ? (
        <p className="rounded-lg border border-dashed border-line-strong p-6 text-center text-sm text-fg-subtle">
          {sgpError || error}
        </p>
      ) : games === null ? (
        <ul className="space-y-2" aria-label="Loading games">
          {Array.from({ length: 3 }, (_, i) => (
            <li
              key={i}
              className="h-[4.5rem] animate-pulse rounded-lg border border-line bg-surface"
            />
          ))}
        </ul>
      ) : games.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line-strong p-6 text-center text-sm text-fg-subtle">
          No games yet.
        </p>
      ) : (
        <ul className="space-y-2">
          {games.map((game) => (
            <GameRow
              key={game.matchId}
              game={game}
              puuid={puuid ?? ''}
              onOpenPlayer={(player) => onOpenHistory(player)}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

/** @param {{ phase: string | null }} props */
function PhasePill({ phase }) {
  const label = phaseLabel(phase)
  if (!label) return null
  const { dot, text } = TONES[phaseTone(phase)]
  return (
    <span
      role="status"
      aria-label={`Game status: ${label}`}
      className={`inline-flex shrink-0 items-center gap-2 rounded-full border border-line bg-raised px-3 py-1.5 text-sm ${text}`}
    >
      <span className={`size-2 rounded-full ${dot}`} />
      {label}
    </span>
  )
}
