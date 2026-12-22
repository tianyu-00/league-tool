import { useState } from 'react'
import GameIcon from '@/components/GameIcon.jsx'
import Panel from '@/components/Panel.jsx'
import { useGameNames } from '@/lib/hooks.js'
import { percent } from '@/lib/mayhem.js'

/**
 * @typedef {{ ids: number[], games: number, pickRate: number, winRate: number | null, avgPlace?: number | null, firstRate?: number | null }} Option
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
 * A champion's build: summoner spells, items and skill order (OP.GG at Emerald+); the win rates
 * here are the build's, not an augment's. For ARAM: Mayhem it is normal ARAM's, as Mayhem has no
 * build data of its own.
 *
 * @param {{
 *   championId: number,
 *   build: Build,
 *   canApplySpells: boolean,
 *   note?: string,
 *   importRequest?: { mode: 'aram' | 'rift' | 'urf' | 'arena', position: string | null },
 *   lastItemsTitle?: string,
 *   canImport?: boolean,
 * }} props
 *   canApplySpells: in a champion select of this mode, so each spell pair gets a button that sets
 *   it. note: what the data is, under the title. importRequest: which mode's build the item set is
 *   made from (none: normal ARAM's, for Mayhem).
 */
export default function BuildPanel({
  championId,
  build,
  canApplySpells,
  note,
  importRequest,
  canImport = true,
  lastItemsTitle = 'Most picked last items',
}) {
  const spells = useGameNames('summoner-spell')
  const items = useGameNames('item')

  return (
    <section aria-labelledby="mayhem-build" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="mayhem-build" className="text-lg font-semibold">
          Build
        </h2>
        <span className="text-xs text-fg-subtle">
          {note ??
            `Normal ARAM at Emerald+ (${build.games.toLocaleString()} games): Mayhem has no build data`}
        </span>
      </div>
      {canImport && <ImportItemSet championId={championId} request={importRequest} />}

      <div className="grid gap-4 @3xl:grid-cols-2">
        {build.summonerSpells.length > 0 && (
          <Group title="Summoner spells" total={build.summonerSpells.length} initial={3}>
            {(count) => (
              <Options
                kind="summoner-spell"
                options={build.summonerSpells.slice(0, count)}
                names={spells}
                canApply={canApplySpells}
              />
            )}
          </Group>
        )}

        <Group
          title="Skill order"
          total={Math.max(build.skillOrders.length, build.skillPriorities.length)}
          initial={1}
        >
          {(count) => (
            <SkillOrders
              priorities={build.skillPriorities.slice(0, count)}
              orders={build.skillOrders.slice(0, count)}
            />
          )}
        </Group>

        <Group title="Starting items" total={build.starterItems.length} initial={2}>
          {(count) => (
            <Options kind="item" options={build.starterItems.slice(0, count)} names={items} />
          )}
        </Group>

        <Group title="Core items" total={build.coreItems.length} initial={3}>
          {(count) => (
            <Options kind="item" options={build.coreItems.slice(0, count)} names={items} />
          )}
        </Group>

        <Group title="Boots" total={build.boots.length} initial={2}>
          {(count) => <Options kind="item" options={build.boots.slice(0, count)} names={items} />}
        </Group>

        <Group title={lastItemsTitle} total={build.lastItems.length} initial={5}>
          {(count) =>
            build.lastItems.length === 0 ? (
              <p className="text-sm text-fg-subtle">No data.</p>
            ) : (
              <ul className="flex flex-wrap gap-3">
                {build.lastItems.slice(0, count).map((option, i) => (
                  <li key={`${i}-${option.ids.join('-')}`} className="space-y-1 text-center">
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
            )
          }
        </Group>
      </div>
    </section>
  )
}

/**
 * Adds the build to the League client as an item set (only this app's own set is replaced).
 *
 * @param {{ championId: number, request?: { mode: string, position: string | null } }} props
 */
function ImportItemSet({ championId, request }) {
  const [state, setState] = useState(
    /** @type {{ championId: number, ok: boolean, text: string } | null} */ (null),
  )
  const [busy, setBusy] = useState(false)

  async function run() {
    setBusy(true)
    const result = await window.api.importItemSet(championId, request)
    setBusy(false)
    setState({
      championId,
      ok: result.ok,
      text: result.ok ? `Added “${result.title}” to your item sets` : result.error.message,
    })
  }

  // The answer belongs to the champion it was for.
  const shown = state?.championId === championId ? state : null
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={busy}
        onClick={run}
        className="h-8 rounded-md border border-line-strong px-3 text-sm font-medium text-fg-soft hover:bg-raised hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
      >
        Import as item set
      </button>
      {shown && (
        <span
          role={shown.ok ? 'status' : 'alert'}
          className={`text-xs ${shown.ok ? 'text-ok' : 'text-danger'}`}
        >
          {shown.text}
        </span>
      )}
    </div>
  )
}

/**
 * A build card that shows its first `initial` entries, with a "Show all N" toggle when there are
 * more.
 *
 * @param {{
 *   title: string,
 *   total: number,
 *   initial: number,
 *   children: (count: number) => import('react').ReactNode,
 * }} props  children: renders the first `count` entries.
 */
function Group({ title, total, initial, children }) {
  const [all, setAll] = useState(false)
  return (
    <Panel
      title={title}
      note={
        total > initial && (
          <button
            type="button"
            aria-expanded={all}
            onClick={() => setAll((value) => !value)}
            className="rounded text-accent hover:text-accent-hover hover:underline focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
          >
            {all ? 'Show less' : `Show all ${total}`}
          </button>
        )
      }
    >
      {children(all ? total : initial)}
    </Panel>
  )
}

/**
 * The most played skill order and which ability is maxed first, then, when expanded, the others.
 *
 * @param {{ priorities: Skills[], orders: Skills[] }} props
 */
function SkillOrders({ priorities, orders }) {
  if (orders.length === 0 && priorities.length === 0) {
    return <p className="text-sm text-fg-subtle">No skill data.</p>
  }
  return (
    <div className="space-y-4">
      {priorities.length > 0 && (
        <ul className="space-y-1">
          {priorities.map((priority, i) => (
            <li key={`${i}-${priority.order.join('')}`} className="text-sm text-fg-soft">
              Max <span className="font-semibold text-fg">{priority.order.join(' > ')}</span>
              <span className="text-xs text-fg-muted"> · {stats(priority)}</span>
            </li>
          ))}
        </ul>
      )}
      {orders.map((order, n) => (
        <div key={`${n}-${order.order.join('')}`} className="space-y-1.5">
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
          <p className="text-xs text-fg-muted">
            {n === 0 ? 'Most played order' : `Order ${n + 1}`} · {stats(order)}
          </p>
        </div>
      ))}
    </div>
  )
}

/** @param {{ pickRate: number, winRate: number | null, avgPlace?: number | null }} row */
const stats = (row) =>
  `${percent(row.pickRate)} picked · ${percent(row.winRate)} win` +
  (row.avgPlace ? ` · ${row.avgPlace.toFixed(2)} avg place` : '')

/**
 * @param {{
 *   kind: 'item' | 'summoner-spell',
 *   options: Option[],
 *   names: Record<number, string>,
 *   size?: string,
 *   canApply?: boolean,
 * }} props  canApply: spell pairs only; each row gets a button that sets the pair in champion select.
 */
function Options({ kind, options, names, size = 'size-8', canApply = false }) {
  // Which pair was last set (or refused), so the answer shows on its own row.
  const [last, setLast] = useState(
    /** @type {{ key: string, ok: boolean, text: string } | null} */ (null),
  )
  const [busy, setBusy] = useState(false)

  /** @param {Option} option */
  async function apply(option) {
    setBusy(true)
    const result = await window.api.applySummonerSpells(option.ids[0], option.ids[1])
    setBusy(false)
    setLast({
      key: option.ids.join('-'),
      ok: result.ok,
      text: result.ok ? (result.changed ? 'Set' : 'Already set') : result.error.message,
    })
  }

  if (options.length === 0) return <p className="text-sm text-fg-subtle">No data.</p>
  return (
    <ul className="space-y-2">
      {options.map((option, n) => (
        <li
          key={`${n}-${option.ids.join('-')}`}
          className="flex flex-wrap items-center gap-x-3 gap-y-1"
        >
          <span className="flex gap-1">
            {option.ids.map((id, i) => (
              <GameIcon key={i} kind={kind} id={id} title={names[id]} className={size} />
            ))}
          </span>
          <span className="text-xs text-fg-muted tabular-nums">{stats(option)}</span>
          {canApply && (
            <span className="ml-auto flex items-center gap-2">
              {last?.key === option.ids.join('-') && (
                <span
                  role={last.ok ? 'status' : 'alert'}
                  className={`text-xs ${last.ok ? 'text-ok' : 'text-danger'}`}
                >
                  {last.text}
                </span>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => apply(option)}
                className="h-7 rounded-md border border-line-strong px-3 text-xs font-medium text-fg-soft hover:bg-raised hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
              >
                Use
              </button>
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}
