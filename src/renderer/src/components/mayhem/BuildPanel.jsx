import GameIcon from '@/components/GameIcon.jsx'
import Panel from '@/components/Panel.jsx'
import { useGameNames } from '@/lib/hooks.js'
import { percent } from '@/lib/mayhem.js'

/**
 * @typedef {{ ids: number[], games: number, pickRate: number, winRate: number | null }} Option
 * @typedef {{ order: string[], games: number, pickRate: number, winRate: number | null }} Skills
 * @typedef {{
 *   games: number,
 *   summonerSpells: Option[],
 *   starterItems: Option[],
 *   coreItems: Option[],
 *   boots: Option[],
 *   lastItems: Option[],
 *   skillOrders: Skills[],
 *   skillPriorities: Skills[],
 * }} Build
 */

/**
 * A champion's build: summoner spells, items and skill order. Mayhem has no build data of its
 * own, so this is normal ARAM at Emerald+ (OP.GG); the win rates here are the build's, not an
 * augment's.
 *
 * @param {{ build: Build }} props
 */
export default function BuildPanel({ build }) {
  const spells = useGameNames('summoner-spell')
  const items = useGameNames('item')
  const priority = build.skillPriorities[0]
  const order = build.skillOrders[0]

  return (
    <section aria-labelledby="mayhem-build" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="mayhem-build" className="text-lg font-semibold">
          Build
        </h2>
        <span className="text-xs text-fg-subtle">
          Normal ARAM at Emerald+ ({build.games.toLocaleString()} games): Mayhem has no build data
        </span>
      </div>

      <div className="grid gap-4 @3xl:grid-cols-2">
        <Panel title="Summoner spells">
          <Options
            kind="summoner-spell"
            options={build.summonerSpells.slice(0, 3)}
            names={spells}
            size="size-8"
          />
        </Panel>

        <Panel title="Skill order">
          {priority ? (
            <p className="text-sm text-fg-soft">
              Max <span className="font-semibold text-fg">{priority.order.join(' > ')}</span>
              <span className="text-xs text-fg-muted"> · {stats(priority)}</span>
            </p>
          ) : null}
          {order ? (
            <div className="space-y-1.5">
              <ol className="flex flex-wrap gap-1" aria-label="Ability to level at each level">
                {order.order.map((ability, i) => (
                  <li
                    key={i}
                    title={`Level ${i + 1}`}
                    className={`grid size-6 place-items-center rounded text-[0.6875rem] font-medium ${
                      ability === 'R' ? 'bg-accent text-on-accent' : 'bg-raised text-fg-soft'
                    }`}
                  >
                    {ability}
                  </li>
                ))}
              </ol>
              <p className="text-xs text-fg-muted">Most played order · {stats(order)}</p>
            </div>
          ) : (
            <p className="text-sm text-fg-subtle">No skill data.</p>
          )}
        </Panel>

        <Panel title="Starting items">
          <Options kind="item" options={build.starterItems.slice(0, 2)} names={items} />
        </Panel>

        <Panel title="Core items">
          <Options kind="item" options={build.coreItems.slice(0, 3)} names={items} />
        </Panel>

        <Panel title="Boots">
          <Options kind="item" options={build.boots.slice(0, 2)} names={items} />
        </Panel>

        <Panel title="Most picked last items">
          {build.lastItems.length === 0 ? (
            <p className="text-sm text-fg-subtle">No data.</p>
          ) : (
            <ul className="flex flex-wrap gap-3">
              {build.lastItems.map((option) => (
                <li key={option.ids.join('-')} className="space-y-1 text-center">
                  <GameIcon
                    kind="item"
                    id={option.ids[0]}
                    title={items[option.ids[0]]}
                    className="mx-auto size-8"
                  />
                  <span className="block text-[0.6875rem] text-fg-muted tabular-nums">
                    {percent(option.pickRate)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </section>
  )
}

/** @param {{ pickRate: number, winRate: number | null }} row */
const stats = (row) => `${percent(row.pickRate)} picked · ${percent(row.winRate)} win`

/**
 * @param {{
 *   kind: 'item' | 'summoner-spell',
 *   options: Option[],
 *   names: Record<number, string>,
 *   size?: string,
 * }} props
 */
function Options({ kind, options, names, size = 'size-8' }) {
  if (options.length === 0) return <p className="text-sm text-fg-subtle">No data.</p>
  return (
    <ul className="space-y-2">
      {options.map((option) => (
        <li key={option.ids.join('-')} className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="flex gap-1">
            {option.ids.map((id, i) => (
              <GameIcon key={i} kind={kind} id={id} title={names[id]} className={size} />
            ))}
          </span>
          <span className="text-xs text-fg-muted tabular-nums">{stats(option)}</span>
        </li>
      ))}
    </ul>
  )
}
