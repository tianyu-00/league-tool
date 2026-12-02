import ProfileIcon from '@/components/ProfileIcon.jsx'
import RankEmblem from '@/components/RankEmblem.jsx'
import { rankLabel, recordLabel, tierClass } from '@/lib/ranked.js'

/**
 * @typedef {{ gameName: string, tagLine: string, level: number, profileIconId: number }} CardPlayer
 * @typedef {{ solo: import('@/lib/ranked.js').QueueRank | null,
 *   flex: import('@/lib/ranked.js').QueueRank | null,
 *   lastSeasonBest: { tier: string, division: string | null } | null }} CardRanked
 */

/**
 * Profile card: icon, Riot ID, level and region, optional content on the right (e.g. the game
 * status), and the ranked standing underneath. Shows placeholders while `player` or `ranked` load.
 *
 * @param {{
 *   player: CardPlayer | null,
 *   ranked: CardRanked | null,
 *   region?: string | null,
 *   aside?: import('react').ReactNode,
 *   rankedError?: string | null,
 * }} props
 */
export default function PlayerCard({ player, ranked, region, aside, rankedError }) {
  return (
    <div className="rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-center gap-5 p-5">
        {player ? (
          <ProfileIcon iconId={player.profileIconId} name={player.gameName} />
        ) : (
          <div className="size-16 shrink-0 animate-pulse rounded-xl bg-raised" />
        )}

        <div className="min-w-0 flex-1">
          {player ? (
            <>
              {/* Baseline-aligned so the smaller tag sits on the name's text line. */}
              <div className="flex min-w-0 items-baseline gap-1.5">
                <span data-part="name" className="truncate text-xl font-semibold">
                  {player.gameName}
                </span>
                <span data-part="tag" className="shrink-0 text-sm text-fg-subtle">
                  #{player.tagLine}
                </span>
              </div>
              <p className="mt-1 text-sm text-fg-muted tabular-nums">
                Level {player.level}
                {region && <span className="text-fg-subtle"> · {region}</span>}
              </p>
            </>
          ) : (
            <div className="space-y-2" aria-label="Loading player">
              <div className="h-5 w-40 animate-pulse rounded bg-raised" />
              <div className="h-4 w-24 animate-pulse rounded bg-raised" />
            </div>
          )}
        </div>

        {aside}
      </div>

      {rankedError ? (
        <p className="border-t border-line px-5 py-4 text-sm text-fg-subtle">{rankedError}</p>
      ) : (
        <RankedRows ranked={ranked} />
      )}
    </div>
  )
}

/** @param {{ ranked: CardRanked | null }} props */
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
      <RankEmblem tier={rank?.tier ?? null} className="size-16" />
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
