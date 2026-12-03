import GameIcon from '@/components/GameIcon.jsx'
import RankEmblem from '@/components/RankEmblem.jsx'
import { lastGames, modeOf, modeRecord, togetherGroups } from '@/lib/champ-select.js'
import { timeAgo } from '@/lib/format.js'
import { useChampSelect, useGameNames, usePlayerProfiles } from '@/lib/hooks.js'
import { rankLabel, recordLabel, tierClass } from '@/lib/ranked.js'

// A group of players who often play together gets one of these (a colour and a letter, so the
// colour is never the only sign).
const GROUPS = [
  { border: 'border-accent', text: 'text-accent', letter: 'A' },
  { border: 'border-tier-master', text: 'text-tier-master', letter: 'B' },
  { border: 'border-tier-platinum', text: 'text-tier-platinum', letter: 'C' },
]

/** @typedef {import('../../../main/services/champ-select-service.js').ChampSelectPlayer} Player */
/** @typedef {import('@/lib/hooks.js').PlayerProfile} Profile */

/** The player's best ranked line: solo/duo, else flex. @param {any} ranked */
function bestRank(ranked) {
  const pick = ranked?.solo?.tier
    ? ['Solo', ranked.solo]
    : ranked?.flex?.tier
      ? ['Flex', ranked.flex]
      : null
  return pick ? { queue: pick[0], rank: pick[1] } : null
}

/** @param {{ game: ReturnType<typeof lastGames>[number] }} props */
function RecentGame({ game }) {
  const champions = useGameNames('champion')
  const tone = game.remake ? 'text-warn' : game.win ? 'text-ok' : 'text-danger'
  return (
    <li
      className="flex items-center gap-1.5 rounded bg-raised/60 px-1.5 py-1 text-xs"
      title={`${champions[game.championId] ?? ''} · ${game.kills}/${game.deaths}/${game.assists} · ${timeAgo(game.endedAt)}`}
    >
      <GameIcon kind="champion" id={game.championId} className="size-5" />
      <span className={`w-3 font-semibold ${tone}`}>
        {game.remake ? 'R' : game.win ? 'W' : 'L'}
      </span>
      <span className="text-fg-muted tabular-nums">
        {game.kills}/{game.deaths}/{game.assists}
      </span>
    </li>
  )
}

/**
 * @param {{
 *   player: Player,
 *   profile: Profile | undefined,
 *   together: { group: number, size: number, together: number } | undefined,
 *   queueId: number | null,
 *   modeName: string,
 *   onOpenPlayer: (puuid: string) => void,
 * }} props
 */
function PlayerRow({ player, profile, together, queueId, modeName, onOpenPlayer }) {
  const champions = useGameNames('champion')
  const group = together ? GROUPS[together.group % GROUPS.length] : null
  const frame = `rounded-lg border border-line bg-surface p-3 ${group ? `border-l-4 ${group.border}` : ''}`

  if (player.kind !== 'player' || !player.puuid) {
    return (
      <li className={`flex items-center gap-3 ${frame}`}>
        <GameIcon kind="champion" id={player.championId} className="size-10" rounded="rounded-lg" />
        <span className="text-sm text-fg-subtle">
          {player.kind === 'bot' ? 'Bot' : 'Hidden by the League client'}
        </span>
      </li>
    )
  }

  const rank = bestRank(profile?.ranked)
  const record = profile?.games ? modeRecord(profile.games, player.puuid, queueId) : null
  const recent = profile?.games ? lastGames(profile.games, player.puuid, 3) : []

  return (
    <li className={`space-y-2 ${frame}`}>
      <div className="flex items-center gap-3">
        <GameIcon
          kind="champion"
          id={player.championId}
          title={player.championId ? champions[player.championId] : undefined}
          className="size-10"
          rounded="rounded-lg"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2">
            <button
              type="button"
              onClick={() => onOpenPlayer(/** @type {string} */ (player.puuid))}
              title="Open their match history"
              className="min-w-0 truncate rounded text-sm font-medium hover:text-accent hover:underline focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
            >
              {player.gameName}
              <span className="font-normal text-fg-subtle"> #{player.tagLine}</span>
            </button>
            {player.isMe && (
              <span className="rounded bg-accent/20 px-1.5 py-0.5 text-[0.6875rem] font-medium text-accent">
                You
              </span>
            )}
            {group && together && (
              <span
                className={`rounded bg-raised px-1.5 py-0.5 text-[0.6875rem] font-medium ${group.text}`}
                title={`On the same team in ${together.together} of their recent games (a guess from match history, not proof they queued together)`}
              >
                Often together {group.letter} · {together.together} games
              </span>
            )}
          </div>
          <div className="text-xs text-fg-subtle">{player.position ?? ''}</div>
        </div>
        <div className="flex items-center gap-2 text-right">
          {rank ? (
            <>
              <RankEmblem tier={rank.rank.tier} className="size-8" />
              <div className="text-xs">
                <div className={`font-medium ${tierClass(rank.rank.tier)}`}>
                  {rankLabel(rank.rank.tier, rank.rank.division)} · {rank.rank.leaguePoints} LP
                </div>
                <div className="text-fg-muted">
                  {rank.queue} · {recordLabel(rank.rank) ?? 'no games'}
                </div>
              </div>
            </>
          ) : (
            <span className="text-xs text-fg-subtle">{profile ? 'Unranked' : '…'}</span>
          )}
        </div>
      </div>

      {!profile ? (
        <div className="text-xs text-fg-faint">Loading their games…</div>
      ) : !profile.games ? (
        <div className="text-xs text-fg-subtle">Their games are not available.</div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-fg-muted">
            {record === null ? null : record.games === 0 ? (
              <>
                No {modeName} games in {player.isMe ? 'your' : 'their'} last {profile.games.length}
              </>
            ) : (
              <>
                {modeName}:{' '}
                <span className="text-fg-soft">
                  {record.wins}W {record.games - record.wins}L ·{' '}
                  {Math.round((record.wins / record.games) * 100)}%
                </span>{' '}
                in {player.isMe ? 'your' : 'their'} last {profile.games.length}
              </>
            )}
          </div>
          {recent.length > 0 && (
            <ul className="flex gap-1.5" aria-label="Last games">
              {recent.map((game) => (
                <RecentGame key={game.matchId} game={game} />
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  )
}

/**
 * The champion select as the client shows it: both teams where the client names the players, with
 * their rank, their record in this mode, their last games and who often plays together. Players
 * the client hides are only marked as hidden; nothing is looked up for them.
 *
 * @param {{ onOpenPlayer: (puuid: string) => void }} props
 */
export default function ChampSelectPage({ onOpenPlayer }) {
  const champSelect = useChampSelect()
  const queues = useGameNames('queue')
  const named = champSelect.players.filter((p) => p.kind === 'player' && p.puuid)
  const profiles = usePlayerProfiles(named.map((p) => /** @type {string} */ (p.puuid)))

  if (!champSelect.active) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <h1 className="mb-4 text-2xl font-semibold">Champ select</h1>
        <p className="rounded-lg border border-line bg-surface p-6 text-sm text-fg-muted">
          Not in a champion select. When one starts, the players the League client shows by name
          appear here with their rank and recent games.
        </p>
      </div>
    )
  }

  const queueId = champSelect.queueId
  const modeName =
    (queueId !== null && queues[queueId]) ||
    (queueId !== null && modeOf(queueId) === 'mayhem' ? 'Mayhem' : 'this mode')
  const teams = /** @type {const} */ ([
    { id: 'mine', title: 'Your team' },
    { id: 'theirs', title: 'Other team' },
  ])

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      <h1 className="text-2xl font-semibold">Champ select</h1>
      <p className="text-sm text-fg-muted">
        {queueId !== null && queues[queueId] ? queues[queueId] : 'Champion select'}
        {champSelect.phase ? ` · ${champSelect.phase.replace(/_/g, ' ').toLowerCase()}` : ''}
      </p>

      <div className="grid gap-5 @3xl:grid-cols-2">
        {teams.map((team) => {
          const players = champSelect.players.filter((p) => p.team === team.id)
          const together = togetherGroups(
            players
              .filter((p) => p.kind === 'player' && p.puuid && profiles[p.puuid]?.games)
              .map((p) => ({
                puuid: /** @type {string} */ (p.puuid),
                games: /** @type {any[]} */ (profiles[/** @type {string} */ (p.puuid)].games),
              })),
          )
          const allHidden = players.length > 0 && players.every((p) => p.kind === 'hidden')
          return (
            <section key={team.id} aria-label={team.title} className="space-y-2">
              <h2 className="text-xs font-medium tracking-wide text-fg-subtle uppercase">
                {team.title}
              </h2>
              {players.length === 0 ? (
                <p className="rounded-lg border border-line bg-surface p-4 text-sm text-fg-subtle">
                  Nobody listed yet.
                </p>
              ) : (
                <>
                  {allHidden && (
                    <p className="text-xs text-fg-subtle">
                      The League client does not show who these players are, so nothing is looked up
                      for them.
                    </p>
                  )}
                  <ul className="space-y-2">
                    {players.map((player) => (
                      <PlayerRow
                        key={`${player.team}-${player.cellId}`}
                        player={player}
                        profile={player.puuid ? profiles[player.puuid] : undefined}
                        together={player.puuid ? together.get(player.puuid) : undefined}
                        queueId={queueId}
                        modeName={modeName}
                        onOpenPlayer={onOpenPlayer}
                      />
                    ))}
                  </ul>
                </>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}
