import { useState } from 'react'
import ExternalLink from '@/components/ExternalLink.jsx'
import GameIcon from '@/components/GameIcon.jsx'
import AugmentColumns from '@/components/mayhem/AugmentColumns.jsx'
import BuildPanel from '@/components/mayhem/BuildPanel.jsx'
import ComboList from '@/components/mayhem/ComboList.jsx'
import { useChampSelect, useGameNames, useMayhemChampion, useMayhemTiers } from '@/lib/hooks.js'
import { followChampion } from '@/lib/mayhem.js'

const CONTROL =
  'h-9 w-full rounded-md border border-line-strong bg-raised px-3 text-sm text-fg focus:border-accent focus:ring-1 focus:ring-accent focus:outline-none'

/**
 * ARAM: Mayhem: pick a champion to see its augments by rarity, curated combos, build and skill
 * order. During a Mayhem champion select the page follows the player's champion, including bench
 * swaps; picking another champion by hand sticks until the champion changes again.
 */
export default function MayhemPage() {
  const champions = useGameNames('champion')
  const tiers = useMayhemTiers()
  const champSelect = useChampSelect()
  const following = champSelect.active && champSelect.mayhem ? champSelect.championId : null

  // When the champion in champ select changes, show it (adjusting state while rendering, the way
  // React documents it, so no frame shows the old champion).
  const [follow, setFollow] = useState(
    /** @type {{ selected: number | null, seen: number | null }} */ ({
      selected: null,
      seen: null,
    }),
  )
  const current = followChampion(follow, following)
  if (current !== follow) setFollow(current)
  const selected = current.selected
  const setSelected = (/** @type {number | null} */ id) => setFollow({ ...current, selected: id })

  const { loading, data, reload } = useMayhemChampion(selected)

  // Champions that have Mayhem data (all of them if the tier list could not be loaded), by name;
  // none while it loads, so the list does not change under the player.
  const ids =
    tiers === null
      ? []
      : tiers.length > 0
        ? tiers.map((t) => t.championId)
        : Object.keys(champions).map(Number)
  const options = ids
    .filter((id) => champions[id])
    .sort((a, b) => champions[a].localeCompare(champions[b]))
  if (selected && champions[selected] && !options.includes(selected)) options.unshift(selected)

  const ready = Object.keys(champions).length > 0

  return (
    <section className="@container mx-auto w-full max-w-[82rem] space-y-6 p-8">
      <h1 className="text-2xl font-semibold">ARAM Mayhem</h1>

      {!ready ? (
        <Empty>Start the League client and log in to browse champions.</Empty>
      ) : (
        <>
          {champSelect.active && champSelect.mayhem && (
            <div
              role="status"
              className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-accent/40 bg-accent/10 px-4 py-2.5 text-sm"
            >
              <span className="size-2 shrink-0 animate-pulse rounded-full bg-accent" />
              <span className="text-fg">
                {champSelect.championId
                  ? `In champion select: following ${champions[champSelect.championId] ?? 'your champion'}`
                  : 'In champion select: waiting for your champion…'}
              </span>
              {following && selected !== following && (
                <button
                  type="button"
                  onClick={() => setSelected(following)}
                  className="h-7 rounded-md border border-line-strong px-3 text-xs font-medium text-fg-soft hover:bg-raised hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                >
                  Back to {champions[following] ?? 'my champion'}
                </button>
              )}
            </div>
          )}

          <div className="flex items-end gap-3">
            {selected ? (
              <GameIcon
                kind="champion"
                id={selected}
                title={champions[selected]}
                className="size-12"
                rounded="rounded-lg"
              />
            ) : null}
            <div className="w-full max-w-xs">
              <label htmlFor="mayhem-champion" className="mb-1 block text-xs text-fg-subtle">
                Champion
              </label>
              <select
                id="mayhem-champion"
                value={selected ?? ''}
                onChange={(e) => setSelected(e.target.value === '' ? null : Number(e.target.value))}
                className={CONTROL}
              >
                <option value="">Pick a champion…</option>
                {options.map((id) => (
                  <option key={id} value={id}>
                    {champions[id]}
                  </option>
                ))}
              </select>
            </div>
            {data?.ok && data.tier && (
              <p className="pb-2 text-sm text-fg-muted">
                Mayhem tier <span className="font-semibold text-fg">{data.tier.tier}</span> · rank #
                {data.tier.rank}
              </p>
            )}
          </div>

          <Body
            selected={selected}
            loading={loading}
            data={data}
            reload={reload}
            inChampSelect={champSelect.active && champSelect.mayhem}
          />
        </>
      )}

      <p className="text-xs text-fg-subtle">
        Data: <ExternalLink href="https://op.gg/">OP.GG</ExternalLink> (augments, builds, tiers).
        Data: <ExternalLink href="https://arammayhem.com/data/">arammayhem.com</ExternalLink>{' '}
        (combos).
      </p>
    </section>
  )
}

/**
 * @param {{
 *   selected: number | null,
 *   loading: boolean,
 *   data: any,
 *   reload: () => void,
 *   inChampSelect: boolean,
 * }} props
 */
function Body({ selected, loading, data, reload, inChampSelect }) {
  if (!selected) return <Empty>Pick a champion to see its augments, combos and build.</Empty>
  if (loading) return <Skeleton />
  if (!data?.ok) {
    return (
      <Empty>
        <p className="mb-3">{data?.error?.message ?? 'Stats are not available right now.'}</p>
        <TryAgain onClick={reload} />
      </Empty>
    )
  }
  const missing = /** @type {string[]} */ (data.unavailable)
  return (
    <div className="space-y-8">
      {missing.length > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-lg border border-warn/40 bg-warn/10 px-4 py-2.5 text-sm text-fg"
        >
          Some data could not be loaded ({missing.join(', ')}).
          <TryAgain onClick={reload} />
        </div>
      )}
      {data.augments && <AugmentColumns augments={data.augments} />}
      {data.combos && <ComboList combos={data.combos} />}
      {data.build && (
        <BuildPanel
          championId={data.championId}
          build={data.build}
          canApplySpells={inChampSelect}
        />
      )}
    </div>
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

function Skeleton() {
  return (
    <div className="space-y-4" aria-label="Loading champion data" role="status">
      <div className="grid gap-4 @3xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-72 animate-pulse rounded-lg bg-surface" />
        ))}
      </div>
      <div className="h-32 animate-pulse rounded-lg bg-surface" />
    </div>
  )
}
