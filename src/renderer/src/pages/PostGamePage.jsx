import { useState } from 'react'
import AugmentIcon from '@/components/AugmentIcon.jsx'
import GameIcon from '@/components/GameIcon.jsx'
import LineChart from '@/components/LineChart.jsx'
import Panel from '@/components/Panel.jsx'
import PlayersPanel from '@/components/PlayersPanel.jsx'
import { compact, duration, kdaRatio, timeAgo } from '@/lib/format.js'
import { useAugmentRarities, useGameNames, useMayhemChampion, usePostGame } from '@/lib/hooks.js'
import { augmentTierClass, augmentTierLabel, percent } from '@/lib/mayhem.js'
import { modeLabel, perMinute, shareOf } from '@/lib/post-game.js'

const METRICS = [
  { id: 'gold', label: 'Gold' },
  { id: 'cs', label: 'CS' },
  { id: 'xp', label: 'Experience' },
  { id: 'level', label: 'Level' },
  { id: 'kills', label: 'Kills' },
  { id: 'deaths', label: 'Deaths' },
  { id: 'assists', label: 'Assists' },
]

/** Whole numbers, thousands as 1.2k; an average of a few players keeps one decimal when small. */
const chartNumber = (/** @type {number} */ v) =>
  v >= 1000 ? compact(Math.round(v / 100) * 100) : String(Math.round(v * 10) / 10)

/**
 * How the game went minute by minute: one stat at a time against time, you against your team's
 * and the enemy team's averages.
 *
 * @param {{ timeline: import('../../../main/services/post-game-timeline.js').PostGameTimeline }} props
 */
function OverTime({ timeline }) {
  const [metric, setMetric] = useState('gold')
  const lines = timeline.metrics[/** @type {keyof typeof timeline.metrics} */ (metric)]
  const label = METRICS.find((m) => m.id === metric)?.label ?? ''
  const series = [
    { id: /** @type {const} */ ('you'), label: 'You', values: lines.me },
    ...(lines.team
      ? [{ id: /** @type {const} */ ('team'), label: 'Your team (average)', values: lines.team }]
      : []),
    ...(lines.enemy
      ? [{ id: /** @type {const} */ ('enemy'), label: 'Enemy team (average)', values: lines.enemy }]
      : []),
  ]
  return (
    <Panel title="Over time">
      <div role="group" aria-label="Stat to chart" className="flex flex-wrap gap-1.5">
        {METRICS.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={metric === m.id}
            onClick={() => setMetric(m.id)}
            className={`rounded-md px-3 py-1 text-xs font-medium focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none ${
              metric === m.id
                ? 'bg-raised text-fg'
                : 'text-fg-muted hover:bg-raised/60 hover:text-fg-soft'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>
      <LineChart times={timeline.times} series={series} label={label} format={chartNumber} />
    </Panel>
  )
}

/** @param {{ label: string, value: import('react').ReactNode, note?: string }} props */
function Stat({ label, value, note }) {
  return (
    <div className="rounded-lg border border-line bg-surface px-4 py-3">
      <div className="text-xs text-fg-subtle">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
      {note && <div className="mt-0.5 text-xs text-fg-muted">{note}</div>}
    </div>
  )
}

/** The augments taken, with OP.GG's tier and pick rate for the champion. @param {{ summary: any }} props */
function Augments({ summary }) {
  const names = useGameNames('augment')
  const rarities = useAugmentRarities()
  const { data } = useMayhemChampion(summary.me.championId)
  const stats = new Map((data?.ok ? data.augments : []).map((/** @type {any} */ a) => [a.id, a]))
  return (
    <Panel title="Augments" note="OP.GG tier and pick rate for this champion">
      <ul className="space-y-2">
        {summary.me.augments.map((/** @type {number} */ id) => {
          const stat = /** @type {any} */ (stats.get(id))
          const name = names[id] || `Augment ${id}`
          return (
            <li key={id} className="flex items-center gap-3">
              <AugmentIcon id={id} rarity={rarities[id]} name={name} className="size-9" />
              <span className="min-w-0 flex-1 truncate text-sm text-fg-soft" title={name}>
                {name}
              </span>
              {stat ? (
                <>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[0.6875rem] font-semibold ${augmentTierClass(stat.tier)}`}
                  >
                    {augmentTierLabel(stat.tier)}
                  </span>
                  <span className="w-12 text-right text-xs text-fg-muted tabular-nums">
                    {percent(stat.pickRate)}
                  </span>
                </>
              ) : (
                <span className="text-xs text-fg-faint">{data ? 'No data' : '…'}</span>
              )}
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

/** The last game that finished, from the client's own end-of-game numbers. */
export default function PostGamePage() {
  const { status, summary } = usePostGame()
  const champions = useGameNames('champion')

  if (!summary) {
    return (
      <div className="mx-auto w-full max-w-[82rem] p-8">
        <h1 className="mb-4 text-2xl font-semibold">Post-game</h1>
        <p className="rounded-lg border border-line bg-surface p-6 text-sm text-fg-muted">
          {status === 'loading'
            ? 'The game just ended, waiting for the League client’s numbers…'
            : status === 'failed'
              ? 'The League client did not give the numbers for the last game.'
              : 'Nothing yet. When a game ends while the app is running, its summary shows here.'}
        </p>
      </div>
    )
  }

  const { me, team } = summary
  const result = summary.remake
    ? { label: 'Remake', text: 'text-warn', edge: 'border-warn/30 bg-warn/[0.06]' }
    : summary.win
      ? { label: 'Victory', text: 'text-ok', edge: 'border-ok/30 bg-ok/[0.06]' }
      : { label: 'Defeat', text: 'text-danger', edge: 'border-danger/30 bg-danger/[0.06]' }
  const csRate = perMinute(me.cs, summary.durationSec)
  const damageShare = shareOf(me.damage, team.damage)
  const participation = shareOf(me.kills + me.assists, team.kills)

  return (
    <div className="mx-auto w-full max-w-[82rem] space-y-4 p-8">
      <h1 className="text-2xl font-semibold">Post-game</h1>

      <section className={`flex flex-wrap items-center gap-4 rounded-lg border p-4 ${result.edge}`}>
        <GameIcon
          kind="champion"
          id={me.championId}
          title={champions[me.championId]}
          className="size-16"
          rounded="rounded-lg"
        />
        <div className="min-w-0 flex-1">
          <div className={`text-2xl font-bold ${result.text}`}>{result.label}</div>
          <div className="text-sm text-fg-muted">
            {champions[me.championId] ?? `Champion ${me.championId}`} · level {me.level} ·{' '}
            {modeLabel(summary)} · {duration(summary.durationSec)}
            {summary.endedAt > 0 && <> · {timeAgo(summary.endedAt)}</>}
          </div>
        </div>
        <div className="text-right">
          <div className="text-2xl font-semibold tabular-nums">
            {me.kills} / <span className="text-danger">{me.deaths}</span> / {me.assists}
          </div>
          <div className="text-xs text-fg-muted">
            {kdaRatio(me)} KDA
            {participation !== null && <> · {participation}% kill participation</>}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat
          label="CS"
          value={me.cs}
          note={csRate === null ? undefined : `${csRate.toFixed(1)} per minute`}
        />
        <Stat label="Gold" value={compact(me.gold)} />
        <Stat
          label="Damage to champions"
          value={compact(me.damage)}
          note={damageShare === null ? undefined : `${damageShare}% of your team`}
        />
        <Stat label="Damage taken" value={compact(me.damageTaken)} />
        <Stat label="Healing" value={compact(me.healing)} />
        {me.vision > 0 ? (
          <Stat label="Vision score" value={me.vision} />
        ) : (
          <Stat label="Turrets" value={me.turrets} />
        )}
      </div>

      <Panel title="Build">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex gap-1.5">
            {me.items.map((/** @type {number} */ id, i) => (
              <GameIcon key={`${id}-${i}`} kind="item" id={id} className="size-10" />
            ))}
          </div>
          <div className="flex gap-1.5">
            {me.spells.map((/** @type {number} */ id) => (
              <GameIcon key={id} kind="summoner-spell" id={id} className="size-10" />
            ))}
          </div>
        </div>
      </Panel>

      <PlayersPanel board={summary.board ?? []} mayhem={summary.mayhem} />

      {summary.timeline && <OverTime timeline={summary.timeline} />}

      {summary.mayhem && me.augments.length > 0 && <Augments summary={summary} />}
    </div>
  )
}
