import { useCallback, useEffect, useRef, useState } from 'react'
import GameRow from '@/components/GameRow.jsx'
import HistorySidebar from '@/components/HistorySidebar.jsx'
import PhasePill from '@/components/PhasePill.jsx'
import PlayerCard from '@/components/PlayerCard.jsx'
import { RefreshIcon } from '@/components/icons.jsx'
import { useGameNames, useSgpStatus, useStickyTop } from '@/lib/hooks.js'
import { REFRESH_DELAYS_MS, gameEnded, withNewGames } from '@/lib/history-refresh.js'

// The first page and each scroll-loaded page: 20 games (the most one request allows).
const PAGE_SIZE = 20

/**
 * One player's match history (one tab). The next page loads by itself when the end of the list
 * scrolls into view. Opening another player (search, a name in a game or the side panel) goes
 * through `onOpenPlayer`, which opens or switches to that player's tab.
 *
 * @param {{
 *   status: 'disconnected' | 'connecting' | 'connected',
 *   loggedIn: boolean,
 *   initialPuuid?: string | null,
 *   ownPuuid?: string | null,
 *   ownRanked?: import('@/components/PlayerCard.jsx').CardRanked | null,
 *   phase?: string | null,
 *   onOpenPlayer: (puuid: string | null) => void,
 *   onPlayerLoaded?: (player: { gameName: string, tagLine: string, profileIconId: number }) => void,
 * }} props
 *   initialPuuid: this tab's player; null/undefined = the logged-in player.
 *   ownPuuid / ownRanked / phase: the logged-in player, their rank as the client pushes it (live,
 *   e.g. right after a ranked game) and the client's game status, used on their own card.
 */
export default function MatchHistoryPage({
  status,
  loggedIn,
  initialPuuid = null,
  ownPuuid = null,
  ownRanked = null,
  phase = null,
  onOpenPlayer,
  onPlayerLoaded,
}) {
  const { status: sgp } = useSgpStatus()
  // 2rem: the page's bottom padding.
  const sidebarRef = useStickyTop(2)
  const [query, setQuery] = useState('')
  const [searchError, setSearchError] = useState(/** @type {string | null} */ (null))
  const [searching, setSearching] = useState(false)

  const [player, setPlayer] = useState(/** @type {any} */ (null))
  const [playerError, setPlayerError] = useState(/** @type {string | null} */ (null))
  const [ranked, setRanked] = useState(/** @type {any} */ (null))
  const [rankedError, setRankedError] = useState(/** @type {string | null} */ (null))

  const [games, setGames] = useState(/** @type {any[]} */ ([]))
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [pageError, setPageError] = useState(/** @type {string | null} */ (null))
  // Queue filter, applied by Riot (so older games of that queue are found too); null = all.
  const [queueFilter, setQueueFilter] = useState(/** @type {number | null} */ (null))
  const queues = useGameNames('queue')

  // Bumped whenever the shown player changes; answers for an older player are dropped.
  const session = useRef(0)
  // Bumped whenever the game list starts over (new player or queue); older pages are dropped.
  const list = useRef(0)
  const sentinel = useRef(/** @type {HTMLDivElement | null} */ (null))
  const scrollTop = useRef(/** @type {HTMLDivElement | null} */ (null))

  const loadPage = useCallback(async (puuid, start, queueId) => {
    const current = list.current
    setLoading(true)
    setPageError(null)
    const result = await window.api.getMatchHistory({ puuid, start, count: PAGE_SIZE, queueId })
    if (current !== list.current) return
    setLoading(false)
    if (!result.ok) {
      setPageError(result.error.message)
      return
    }
    setGames((previous) => [...previous, ...result.games])
    setHasMore(result.hasMore)
  }, [])

  /** Load this tab's player: their card, rank and first page. */
  const loadPlayer = useCallback(
    async (puuid) => {
      const current = ++session.current
      list.current++
      setPlayer(null)
      setPlayerError(null)
      setRanked(null)
      setRankedError(null)
      setGames([])
      setQueueFilter(null)
      setHasMore(false)
      setPageError(null)
      setLoading(false)
      scrollTop.current?.scrollIntoView({ block: 'start' })

      const found = await window.api.getPlayer(puuid)
      if (current !== session.current) return
      if (!found.ok) {
        setPlayerError(found.error.message)
        return
      }
      setPlayer(found.player)
      onPlayerLoaded?.(found.player)
      window.api.getPlayerRanked(found.player.puuid).then((r) => {
        if (current !== session.current) return
        if (r.ok) setRanked(r.ranked)
        else setRankedError(r.error.message)
      })
      loadPage(found.player.puuid, 0, null)
    },
    [loadPage, onPlayerLoaded],
  )

  // Start with the requested player (or the logged-in one) once remote data is available.
  const ready = status === 'connected' && loggedIn && sgp.state === 'ok'
  useEffect(() => {
    if (ready && !player && !playerError && session.current === 0) {
      loadPlayer(initialPuuid ?? undefined)
    }
  }, [ready, player, playerError, loadPlayer, initialPuuid])

  // Load the next page when the end of the list comes into view.
  useEffect(() => {
    const target = sentinel.current
    if (!target || !player || !hasMore || loading || pageError) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect()
          loadPage(player.puuid, games.length, queueFilter)
        }
      },
      { rootMargin: '0px 0px 400px 0px' },
    )
    observer.observe(target)
    return () => observer.disconnect()
  }, [player, hasMore, loading, pageError, games.length, queueFilter, loadPage])

  // After a game: ask for the first page again (skipping main's cache) until the new game is
  // listed, which can take a while. Only for the logged-in player's own tab.
  const lastPhase = useRef(/** @type {string | null} */ (null))
  const refreshRun = useRef(0)
  const shown = useRef(games)
  useEffect(() => {
    shown.current = games
  }, [games])
  const own = !!player && player.puuid === ownPuuid
  const puuidNow = player?.puuid
  useEffect(() => {
    const ended = gameEnded(lastPhase.current, phase)
    lastPhase.current = phase
    if (!ended || !own || !puuidNow) return
    const run = ++refreshRun.current
    const listAtStart = list.current
    const over = () => run !== refreshRun.current || listAtStart !== list.current
    ;(async () => {
      for (const delay of REFRESH_DELAYS_MS) {
        await new Promise((resolve) => setTimeout(resolve, delay))
        // Another game, another tab or a changed filter since: this run is over.
        if (over()) return
        const result = await window.api.getMatchHistory({
          puuid: puuidNow,
          start: 0,
          count: PAGE_SIZE,
          queueId: queueFilter,
          fresh: true,
        })
        if (over() || !result.ok) continue
        const known = new Set(shown.current.map((game) => game.matchId))
        if (result.games.some((game) => !known.has(game.matchId))) {
          setGames((previous) => withNewGames(previous, result.games).games)
          return
        }
      }
    })()
    // Only a change of phase starts a run; the rest is read when it does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase])

  // The refresh button: this tab's first page again (skipping main's cache) and their rank.
  const [refreshing, setRefreshing] = useState(false)
  const [refreshNote, setRefreshNote] = useState(/** @type {string | null} */ (null))
  async function refresh() {
    if (!player || refreshing) return
    const current = session.current
    const listAtStart = list.current
    setRefreshing(true)
    setRefreshNote(null)
    const [result, rankedResult] = await Promise.all([
      window.api.getMatchHistory({
        puuid: player.puuid,
        start: 0,
        count: PAGE_SIZE,
        queueId: queueFilter,
        fresh: true,
      }),
      window.api.getPlayerRanked(player.puuid),
    ])
    setRefreshing(false)
    // Another player or a changed filter in the meantime: the answers are for the old view.
    if (current !== session.current || listAtStart !== list.current) return
    if (rankedResult.ok) setRanked(rankedResult.ranked)
    if (!result.ok) {
      setRefreshNote(`Could not refresh: ${result.error.message}`)
      return
    }
    const known = new Set(shown.current.map((game) => game.matchId))
    const added = result.games.filter((game) => !known.has(game.matchId)).length
    if (added > 0) setGames((previous) => withNewGames(previous, result.games).games)
    setRefreshNote(added > 0 ? `${added} new ${added === 1 ? 'game' : 'games'}` : 'Up to date')
  }
  // The note goes away by itself.
  useEffect(() => {
    if (!refreshNote) return
    const timer = setTimeout(() => setRefreshNote(null), 4000)
    return () => clearTimeout(timer)
  }, [refreshNote])

  /** Show only one queue's games (null = all): the list starts over from Riot. */
  function changeQueue(/** @type {number | null} */ queueId) {
    if (!player || queueId === queueFilter) return
    list.current++
    setQueueFilter(queueId)
    setGames([])
    setHasMore(false)
    loadPage(player.puuid, 0, queueId)
  }

  async function handleSearch(event) {
    event.preventDefault()
    setSearchError(null)
    const text = query.trim()
    if (!text) {
      onOpenPlayer(null)
      return
    }
    setSearching(true)
    const result = await window.api.lookupPlayer(text)
    setSearching(false)
    if (!result.ok) {
      setSearchError(result.error.message)
      return
    }
    setQuery('')
    onOpenPlayer(result.player.puuid)
  }

  const isSelf = !!player && player.puuid === ownPuuid

  if (status !== 'connected' || !loggedIn) {
    return (
      <Shell>
        <Empty>
          {status === 'connecting'
            ? 'Connecting to the League client…'
            : 'Start the League client and log in to see match history.'}
        </Empty>
      </Shell>
    )
  }

  return (
    <Shell>
      <div ref={scrollTop} />
      <form onSubmit={handleSearch} className="space-y-2" role="search">
        <div className="flex gap-2">
          <label htmlFor="riot-id" className="sr-only">
            Riot ID
          </label>
          <input
            id="riot-id"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search a Riot ID, e.g. Name#TAG (empty: you)"
            spellCheck={false}
            className="h-9 min-w-0 flex-1 rounded-md border border-line-strong bg-raised px-3 text-sm text-fg placeholder:text-fg-faint focus:border-accent focus:ring-1 focus:ring-accent focus:outline-none"
          />
          <button
            type="submit"
            disabled={searching}
            className="h-9 rounded-md bg-accent px-4 text-sm font-medium text-on-accent hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-40"
          >
            {searching ? 'Searching…' : 'Search'}
          </button>
          <button
            type="button"
            onClick={refresh}
            disabled={!player || refreshing}
            title="Load the newest games and the rank again"
            className="flex h-9 items-center gap-2 rounded-md border border-line-strong px-3 text-sm text-fg-muted hover:bg-raised hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-40"
          >
            <RefreshIcon className={`size-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
        <p
          role="status"
          className={`h-4 text-xs ${refreshNote?.startsWith('Could not') ? 'text-danger' : 'text-fg-muted'}`}
        >
          {refreshNote}
        </p>
        {searchError && (
          <p role="alert" className="text-sm text-danger">
            {searchError}
          </p>
        )}
      </form>

      {sgp.state === 'error' ? (
        // The login check failed; checking again re-runs it and, once it passes, loads the player.
        <Empty>
          <p className="mb-3">{sgp.error}</p>
          <TryAgain onClick={() => window.api.checkSgp()} />
        </Empty>
      ) : playerError ? (
        <Empty>
          <p className="mb-3">{playerError}</p>
          <TryAgain onClick={() => loadPlayer(initialPuuid ?? undefined)} />
        </Empty>
      ) : (
        <>
          <PlayerCard
            player={player}
            ranked={isSelf && ownRanked ? ownRanked : ranked}
            rankedError={rankedError}
            aside={isSelf ? <PhasePill phase={phase} /> : null}
            region={sgp.region}
          />

          <div className="grid items-start gap-6 lg:grid-cols-[19rem_minmax(0,1fr)]">
            {/* Sticky; when taller than the window it moves with the games until its end in the
                scroll direction shows (bottom scrolling down, top scrolling up). */}
            <div ref={sidebarRef} className="lg:sticky lg:top-0">
              {player && (
                <HistorySidebar
                  games={games}
                  puuid={player.puuid}
                  queueFilter={queueFilter}
                  onQueueFilter={changeQueue}
                  onOpenPlayer={onOpenPlayer}
                />
              )}
            </div>

            <section aria-label="Games" className="@container min-w-0 space-y-3">
              <ul className="space-y-2">
                {player &&
                  games.map((game) => (
                    <GameRow
                      key={game.matchId}
                      game={game}
                      puuid={player.puuid}
                      onOpenPlayer={onOpenPlayer}
                    />
                  ))}
              </ul>
              {loading && <LoadingRows count={games.length === 0 ? 4 : 2} />}

              {pageError && (
                <div className="flex items-center justify-between gap-4 rounded-lg border border-line bg-surface px-4 py-3 text-sm">
                  <span className="text-danger">{pageError}</span>
                  <TryAgain
                    onClick={() => player && loadPage(player.puuid, games.length, queueFilter)}
                  />
                </div>
              )}

              {player && !loading && !pageError && !hasMore && (
                <p className="py-4 text-center text-sm text-fg-subtle">
                  {games.length > 0
                    ? "That's all the games."
                    : queueFilter === null
                      ? 'No games found for this player.'
                      : `No ${queues[queueFilter] ?? 'games of this queue'} games found.`}
                </p>
              )}

              {/* Scroll loading: the next page is requested when this comes into view. */}
              <div ref={sentinel} aria-hidden="true" className="h-px" />
            </section>
          </div>
        </>
      )}
    </Shell>
  )
}

function Shell({ children }) {
  return (
    <section className="mx-auto w-full max-w-[82rem] space-y-6 p-8">
      <h1 className="text-2xl font-semibold">Match history</h1>
      {children}
    </section>
  )
}

function Empty({ children }) {
  return (
    <div className="rounded-lg border border-dashed border-line-strong p-8 text-center text-fg-muted">
      {children}
    </div>
  )
}

/** @param {{ onClick: () => void }} props */
function TryAgain({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="h-8 shrink-0 rounded-md border border-line-strong px-3 text-xs font-medium text-fg-soft hover:bg-raised hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
    >
      Try again
    </button>
  )
}

function LoadingRows({ count }) {
  return (
    <ul className="space-y-2" aria-label="Loading games">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="h-[4.5rem] animate-pulse rounded-lg border border-line bg-surface" />
      ))}
    </ul>
  )
}
