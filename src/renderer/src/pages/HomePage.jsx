import ProfileIcon from '@/components/ProfileIcon.jsx'
import RankEmblem from '@/components/RankEmblem.jsx'
import { phaseLabel, phaseTone } from '@/lib/gameflow.js'
import { useSgpStatus } from '@/lib/hooks.js'
import { emblemUrl, rankLabel, recordLabel, tierClass } from '@/lib/ranked.js'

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
 *     profileIconId: number } | null,
 *   phase: string | null,
 * }} props
 */
export default function HomePage({ status, summoner, phase, ranked }) {
  const { status: sgp } = useSgpStatus()

  return (
    <section className="mx-auto max-w-3xl space-y-8 p-8">
      <h1 className="text-2xl font-semibold">Home</h1>

      {status !== 'connected' ? (
        <div className="rounded-lg border border-dashed border-line-strong p-8 text-center text-fg-muted">
          {status === 'connecting'
            ? 'Connecting to the League client…'
            : 'Start the League client to see your account and game status here.'}
        </div>
      ) : (
        <>
          <div className="rounded-lg border border-line bg-surface">
            <div className="flex flex-wrap items-center gap-5 p-5">
              {summoner ? (
                <ProfileIcon iconId={summoner.profileIconId} name={summoner.gameName} />
              ) : (
                <div className="size-16 shrink-0 animate-pulse rounded-xl bg-raised" />
              )}

              <div className="min-w-0 flex-1">
                {summoner ? (
                  <>
                    {/* Baseline-aligned so the smaller tag sits on the name's text line. */}
                    <div className="flex min-w-0 items-baseline gap-1.5">
                      <span data-part="name" className="truncate text-xl font-semibold">
                        {summoner.gameName}
                      </span>
                      <span data-part="tag" className="shrink-0 text-sm text-fg-subtle">
                        #{summoner.tagLine}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-fg-muted tabular-nums">
                      Level {summoner.summonerLevel}
                      {sgp.region && <span className="text-fg-subtle"> · {sgp.region}</span>}
                    </p>
                  </>
                ) : (
                  <div className="space-y-2" aria-label="Loading account">
                    <div className="h-5 w-40 animate-pulse rounded bg-raised" />
                    <div className="h-4 w-24 animate-pulse rounded bg-raised" />
                  </div>
                )}
              </div>

              <PhasePill phase={phase} />
            </div>

            <RankedRows ranked={ranked} />
          </div>

          <section className="space-y-3" aria-labelledby="recent-games">
            <h2
              id="recent-games"
              className="text-xs font-medium tracking-wide text-fg-subtle uppercase"
            >
              Recent games
            </h2>
            <div className="rounded-lg border border-dashed border-line-strong p-6 text-center text-sm text-fg-subtle">
              Your recent games will appear here once match history is added.
            </div>
          </section>
        </>
      )}
    </section>
  )
}

/**
 * @param {{ ranked: { solo: import('@/lib/ranked.js').QueueRank | null,
 *   flex: import('@/lib/ranked.js').QueueRank | null,
 *   lastSeasonBest: { tier: string, division: string | null } | null } | null }} props
 */
function RankedRows({ ranked }) {
  const lastSeason = ranked?.lastSeasonBest
  return (
    <div className="border-t border-line px-5 py-4">
      <h2 className="sr-only">Ranked</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <RankRow queue="Solo/Duo" rank={ranked?.solo} loading={!ranked} />
        <RankRow queue="Flex" rank={ranked?.flex} loading={!ranked} />
      </div>
      {lastSeason && (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-fg-subtle">
          Best finish last season:
          <RankEmblem tier={lastSeason.tier} className="size-8" />
          <span className={`font-medium ${tierClass(lastSeason.tier)}`}>
            {rankLabel(lastSeason.tier, lastSeason.division)}
          </span>
        </p>
      )}
    </div>
  )
}

/**
 * @param {{ queue: string, rank: import('@/lib/ranked.js').QueueRank | null | undefined,
 *   loading: boolean }} props
 */
function RankRow({ queue, rank, loading }) {
  const label = rank ? rankLabel(rank.tier, rank.division) : null
  const emblem = rank ? emblemUrl(rank.tier) : null
  const record = rank ? recordLabel(rank) : null

  let detail = null
  if (rank && !label) {
    detail = rank.placementsLeft
      ? `${rank.placementsLeft} placement ${rank.placementsLeft === 1 ? 'game' : 'games'} left`
      : 'No ranked games this season'
  } else if (record) {
    detail = record
  }

  if (loading) {
    return (
      <div className="flex items-center gap-3">
        <div className="size-16 shrink-0 animate-pulse rounded-full bg-raised" />
        <div className="space-y-2">
          <div className="h-3 w-16 animate-pulse rounded bg-raised" />
          <div className="h-5 w-24 animate-pulse rounded bg-raised" />
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-w-0 items-center gap-3">
      {emblem ? <RankEmblem tier={rank?.tier ?? null} className="size-16" /> : <UnrankedEmblem />}
      <div className="min-w-0">
        <p className="text-[0.6875rem] font-medium tracking-wide text-fg-subtle uppercase">
          {queue}
        </p>
        <p className="flex items-baseline gap-2">
          <span
            className={`font-semibold ${label ? tierClass(rank?.tier ?? null) : 'text-fg-muted'}`}
          >
            {label ?? 'Unranked'}
          </span>
          {label && (
            <span className="text-sm text-fg-muted tabular-nums">{rank?.leaguePoints} LP</span>
          )}
        </p>
        {detail && <p className="text-xs text-fg-subtle tabular-nums">{detail}</p>}
      </div>
    </div>
  )
}

/** Neutral placeholder in the emblem's spot for unranked queues. */
function UnrankedEmblem() {
  return (
    <div className="flex size-16 shrink-0 items-center justify-center" aria-hidden="true">
      <svg
        viewBox="0 0 24 24"
        className="size-9 text-fg-faint"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      >
        <path d="M12 3 4 6v5c0 4.5 3.2 8.4 8 10 4.8-1.6 8-5.5 8-10V6l-8-3Z" />
        <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.4" strokeLinecap="round" />
        <circle cx="12" cy="16.5" r=".6" fill="currentColor" stroke="none" />
      </svg>
    </div>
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
