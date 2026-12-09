import BenchPanel from '@/components/BenchPanel.jsx'
import GameIcon from '@/components/GameIcon.jsx'
import RankEmblem from '@/components/RankEmblem.jsx'
import { RefreshIcon } from '@/components/icons.jsx'
import {
  groupColourStart,
  lastGames,
  modeOf,
  modeRecord,
  togetherGroups,
} from '@/lib/champ-select.js'
import { kdaRatio, timeAgo } from '@/lib/format.js'
import { useAugmentRarities, useGameNames, useMatchRoster, usePlayerProfiles } from '@/lib/hooks.js'
import { RARITY_RING } from '@/lib/mayhem.js'
import { rankLabel, recordLabel, tierClass } from '@/lib/ranked.js'
import { computeOverview } from '@/lib/stats.js'

// A group of players who often play together gets one of these colours on the top of their cards,
// and on the note at the bottom. Which one a group gets depends on the match (see
// `groupColourStart`), so it is not always the same. The note names who is linked to whom, so the
// colour is never the only sign. Whole class names, so Tailwind finds them.
const GROUPS = [
  { border: 'border-accent', text: 'text-accent' },
  { border: 'border-tier-master', text: 'text-tier-master' },
  { border: 'border-tier-platinum', text: 'text-tier-platinum' },
  { border: 'border-tier-gold', text: 'text-tier-gold' },
  { border: 'border-tier-bronze', text: 'text-tier-bronze' },
]

// How many of a player's last games the card lists, and how many show before it scrolls.
const RECENT_GAMES = 10

// Where the list of players came from, for the line under the title.
const SOURCE_LABEL = {
  'champ-select': 'Champion select',
  game: 'In game',
  after: 'Finished game',
  sample: 'Sample game (debug)',
  none: '',
}

/** @typedef {import('../../../main/services/post-game-service.js').RosterPlayer} Player */
/** @typedef {import('@/lib/hooks.js').PlayerProfile} Profile */

/** A rank line: tier and LP, then the record. @param {{ label: string, rank: any }} props */
function RankLine({ label, rank }) {
  if (!rank?.tier) {
    return (
      <div className="flex min-h-8 items-center gap-2 text-xs text-fg-subtle">
        <span className="w-8 shrink-0">{label}</span>
        Unranked
      </div>
    )
  }
  return (
    <div className="flex min-h-8 items-center gap-2">
      <RankEmblem tier={rank.tier} className="size-7 shrink-0" />
      <div className="min-w-0 text-xs">
        <div className={`truncate font-medium ${tierClass(rank.tier)}`}>
          {label} · {rankLabel(rank.tier, rank.division)} · {rank.leaguePoints} LP
        </div>
        <div className="truncate text-fg-muted">{recordLabel(rank) ?? 'no games'}</div>
      </div>
    </div>
  )
}

/** One of the last games in detail. @param {{ line: ReturnType<typeof lastGames>[number] }} props */
function RecentGame({ line }) {
  const queues = useGameNames('queue')
  const spells = useGameNames('summoner-spell')
  const items = useGameNames('item')
  const augments = useGameNames('augment')
  const rarities = useAugmentRarities()
  const me = line.participant
  const tone = line.remake ? 'text-warn' : line.win ? 'text-ok' : 'text-danger'
  const edge = line.remake ? 'border-warn' : line.win ? 'border-ok' : 'border-danger'
  return (
    <li
      className={`shrink-0 snap-start space-y-1.5 rounded-md border-l-2 bg-raised/50 px-2 py-1.5 ${edge}`}
    >
      <div className="flex items-center gap-2">
        <GameIcon kind="champion" id={line.championId} className="size-7" rounded="rounded-md" />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-1.5 text-xs">
            <span className={`font-semibold ${tone}`}>
              {line.remake ? 'Remake' : line.win ? 'Win' : 'Loss'}
            </span>
            <span className="truncate text-fg-subtle">
              {timeAgo(line.endedAt)} · {queues[line.queueId] ?? ''}
            </span>
          </div>
          <div className="text-xs text-fg-soft tabular-nums">
            {me.kills}/<span className="text-danger">{me.deaths}</span>/{me.assists}{' '}
            <span className="text-fg-subtle">{kdaRatio(me)}</span>
          </div>
        </div>
        <div className="flex shrink-0 gap-0.5">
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
      </div>
      <div className="flex flex-col gap-1 @[18rem]:flex-row @[18rem]:items-center @[18rem]:gap-2">
        <div className="flex gap-0.5">
          {me.items.map((id, i) => (
            <GameIcon
              key={i}
              kind="item"
              id={id}
              title={id ? items[id] : undefined}
              className={i === 6 ? 'ml-0.5 size-4' : 'size-4'}
            />
          ))}
        </div>
        {/* A row of its own on a narrow card (so every game is the same height), beside the items
            on a wide one. */}
        <div className="flex min-h-4 gap-0.5">
          {me.augments.length > 0
            ? me.augments.map((id, i) => (
                <GameIcon
                  key={i}
                  kind="augment"
                  id={id}
                  title={augments[id]}
                  className={`size-4 ${RARITY_RING[rarities[id]] ?? ''}`}
                />
              ))
            : me.runes && (
                <>
                  <GameIcon
                    kind="rune"
                    id={me.runes.keystone}
                    className="size-4"
                    rounded="rounded-full"
                  />
                  <GameIcon
                    kind="rune-style"
                    id={me.runes.subStyle}
                    className="size-4 p-px"
                    rounded="rounded-full"
                  />
                </>
              )}
        </div>
      </div>
    </li>
  )
}

/**
 * @param {{
 *   player: Player,
 *   profile: Profile | undefined,
 *   together: import('@/lib/champ-select.js').Together | undefined,
 *   colourStart: number,
 *   names: Map<string, string>,
 *   reserveTogether: boolean,
 *   queueId: number | null,
 *   modeName: string,
 *   onOpenPlayer: (puuid: string) => void,
 * }} props
 */
function PlayerCard({
  player,
  profile,
  together,
  colourStart,
  names,
  reserveTogether,
  queueId,
  modeName,
  onOpenPlayer,
}) {
  const champions = useGameNames('champion')
  const group = together ? GROUPS[(colourStart + together.group) % GROUPS.length] : null
  const frame = `rounded-lg border border-line bg-surface p-3 ${group ? `border-t-4 ${group.border}` : ''}`

  if (player.kind !== 'player' || !player.puuid) {
    return (
      <li className={`flex items-start gap-3 self-start ${frame}`}>
        <GameIcon kind="champion" id={player.championId} className="size-10" rounded="rounded-lg" />
        <span className="text-sm text-fg-subtle">
          {player.kind === 'bot' ? 'Bot' : 'Hidden by the League client'}
        </span>
      </li>
    )
  }

  const puuid = player.puuid
  const overview = profile?.games ? computeOverview(profile.games, puuid) : null
  const record = profile?.games ? modeRecord(profile.games, puuid, queueId) : null
  const recent = profile?.games ? lastGames(profile.games, puuid, RECENT_GAMES) : []
  const whose = player.isMe ? 'your' : 'their'

  return (
    <li className={`@container flex flex-col space-y-2.5 ${frame}`}>
      <div className="flex items-center gap-2.5">
        <GameIcon
          kind="champion"
          id={player.championId}
          title={player.championId ? champions[player.championId] : undefined}
          className="size-11"
          rounded="rounded-lg"
        />
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => onOpenPlayer(puuid)}
            title="Open their match history"
            className="block max-w-full truncate rounded text-left text-sm font-semibold hover:text-accent hover:underline focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
          >
            {player.gameName}
            <span className="font-normal text-fg-subtle"> #{player.tagLine}</span>
          </button>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-fg-subtle">
              {player.championId ? (champions[player.championId] ?? '') : ''}
              {player.position ? ` · ${player.position}` : ''}
            </span>
            {player.isMe && (
              <span className="rounded bg-accent/20 px-1.5 py-0.5 text-[0.6875rem] font-medium text-accent">
                You
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <RankLine label="Solo" rank={profile?.ranked?.solo} />
        <RankLine label="Flex" rank={profile?.ranked?.flex} />
        {!profile && <p className="text-xs text-fg-faint">Loading…</p>}
      </div>

      {profile && !profile.games ? (
        <p className="text-xs text-fg-subtle">Their games are not available.</p>
      ) : (
        profile && (
          <>
            <section aria-label="Overview of the last games" className="space-y-1">
              <h3 className="text-[0.6875rem] font-medium tracking-wide text-fg-subtle uppercase">
                Last {profile.games?.length ?? 20} games
              </h3>
              {overview && overview.games > 0 ? (
                <>
                  <p className="text-xs text-fg-soft tabular-nums">
                    {overview.wins}W {overview.losses}L ·{' '}
                    {Math.round((overview.winRate ?? 0) * 100)}% ·{' '}
                    {overview.kda === null
                      ? '–'
                      : overview.kda === Infinity
                        ? 'Perfect'
                        : overview.kda.toFixed(2)}{' '}
                    KDA
                  </p>
                  <div className="flex items-center gap-1">
                    {overview.champions.slice(0, 4).map((c) => (
                      <span
                        key={c.championId}
                        className="flex items-center gap-1 rounded bg-raised/60 pr-1.5 text-[0.6875rem] text-fg-muted"
                        title={`${champions[c.championId] ?? ''}: ${c.wins}W ${c.games - c.wins}L`}
                      >
                        <GameIcon kind="champion" id={c.championId} className="size-5" />
                        {c.games}
                      </span>
                    ))}
                  </div>
                  {record && (
                    <p className="text-xs text-fg-muted">
                      {record.games === 0
                        ? `No ${modeName} games in ${whose} last ${profile.games?.length}`
                        : `${modeName}: ${record.wins}W ${record.games - record.wins}L · ${Math.round((record.wins / record.games) * 100)}%`}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-xs text-fg-subtle">No games.</p>
              )}
            </section>

            {recent.length > 0 && (
              <section aria-label="Last games" className="space-y-1.5">
                <h3 className="text-[0.6875rem] font-medium tracking-wide text-fg-subtle uppercase">
                  Last {recent.length} {recent.length === 1 ? 'game' : 'games'}
                  {recent.length > 2 && <span className="normal-case"> · scroll for more</span>}
                </h3>
                {/* Two games show; the rest scroll. The heights are two games and the gap between
                    them: a game is 5.375 rem on a narrow card (two rows of icons) and 4.125 rem on a
                    wide one (see RecentGame). */}
                <ul className="max-h-[11.125rem] snap-y snap-mandatory space-y-1.5 overflow-y-auto @[18rem]:max-h-[8.625rem]">
                  {recent.map((line) => (
                    <RecentGame key={line.matchId} line={line} />
                  ))}
                </ul>
              </section>
            )}
          </>
        )
      )}
      {group && together ? (
        <p
          className={`mt-auto rounded bg-raised px-2 py-1 text-[0.6875rem] leading-snug font-medium ${group.text}`}
          title="Games on the same team, out of the last 20 of each: a guess from match history, not proof they queued together"
        >
          Often with{' '}
          {together.partners
            .map((partner) => `${names.get(partner.puuid) ?? 'a teammate'} ×${partner.games}`)
            .join(', ')}
        </p>
      ) : (
        // In a team where someone has the note, the others keep its room, so the cards line up.
        reserveTogether && <div className="mt-auto h-[1.625rem]" aria-hidden="true" />
      )}
    </li>
  )
}

/**
 * The ten players of the match you are in or just played, from the champion select until the next
 * one starts: your team on top, the other team below. Each player the client shows by name has
 * their ranks, an overview of their last games and the last three in detail. Players the client
 * hides, and bots, are only marked; nothing is looked up for them.
 *
 * @param {{ onOpenPlayer: (puuid: string) => void, togetherThreshold?: number }} props
 *   togetherThreshold: how many shared games make two players "often together" (a setting).
 */
export default function CurrentMatchPage({ onOpenPlayer, togetherThreshold = 3 }) {
  const roster = useMatchRoster()
  const queues = useGameNames('queue')
  const named = roster.players.filter((p) => p.kind === 'player' && p.puuid)
  const { profiles, reload } = usePlayerProfiles(named.map((p) => /** @type {string} */ (p.puuid)))

  if (roster.source === 'none') {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <h1 className="mb-4 text-2xl font-semibold">Current match</h1>
        <p className="rounded-lg border border-line bg-surface p-6 text-sm text-fg-muted">
          No match yet. When a champion select starts, the players the League client shows by name
          appear here with their ranks and recent games, and stay through the game and after it.
        </p>
      </div>
    )
  }

  const queueId = roster.queueId
  const modeName =
    (queueId !== null && queues[queueId]) ||
    (queueId !== null && modeOf(queueId) === 'mayhem' ? 'Mayhem' : 'this mode')
  const teams = /** @type {const} */ ([
    { id: 'mine', title: 'Your team' },
    { id: 'theirs', title: 'Other team' },
  ])

  return (
    <div className="mx-auto max-w-[120rem] space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Current match</h1>
          <p className="text-sm text-fg-muted">
            {SOURCE_LABEL[roster.source]}
            {queueId !== null && queues[queueId] ? ` · ${queues[queueId]}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={reload}
          disabled={named.length === 0}
          title="Load everyone's rank and games again"
          className="flex h-9 items-center gap-2 rounded-md border border-line-strong px-3 text-sm text-fg-muted hover:bg-raised hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-40"
        >
          <RefreshIcon className="size-4" />
          Refresh
        </button>
      </div>

      <BenchPanel />

      {teams.map((team) => {
        const players = roster.players.filter((p) => p.team === team.id)
        const together = togetherGroups(
          players
            .filter((p) => p.kind === 'player' && p.puuid && profiles[p.puuid]?.games)
            .map((p) => ({
              puuid: /** @type {string} */ (p.puuid),
              games: /** @type {any[]} */ (profiles[/** @type {string} */ (p.puuid)].games),
            })),
          togetherThreshold,
        )
        // Names to say who is linked to whom ("you" for yourself).
        const names = new Map(
          players.flatMap((p) =>
            p.puuid ? [[p.puuid, p.isMe ? 'you' : (p.gameName ?? 'a teammate')]] : [],
          ),
        )
        const colourStart = groupColourStart(
          players.flatMap((p) => (p.puuid ? [p.puuid] : [])),
          GROUPS.length,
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
                <ul className="grid grid-cols-[repeat(auto-fit,minmax(max(13.5rem,calc((100%-3rem)/5)),1fr))] gap-3">
                  {players.map((player, i) => (
                    <PlayerCard
                      key={`${player.team}-${i}`}
                      player={player}
                      profile={player.puuid ? profiles[player.puuid] : undefined}
                      together={player.puuid ? together.get(player.puuid) : undefined}
                      colourStart={colourStart}
                      names={names}
                      reserveTogether={together.size > 0}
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
  )
}
