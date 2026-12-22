import { useState } from 'react'
import AugmentIcon from '@/components/AugmentIcon.jsx'
import { useGameNames } from '@/lib/hooks.js'
import { augmentTierClass, augmentTierLabel, groupAugments, percent } from '@/lib/mayhem.js'

/** Augments per rarity before "Show all". */
const TOP = 8

/**
 * A champion's augments in three columns by rarity, best first (OP.GG's tier, then its score; for
 * Arena, which has no tiers, by pick rate). Event augments, which have no rarity, are left out.
 *
 * @param {{ augments: import('@/lib/mayhem.js').MayhemAugment[] }} props
 */
export default function AugmentColumns({ augments }) {
  const names = useGameNames('augment')
  const [showAll, setShowAll] = useState(false)
  const groups = groupAugments(augments, showAll ? Infinity : TOP)
  const canExpand = groups.some((g) => g.total > TOP)

  return (
    <section aria-labelledby="mayhem-augments" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="mayhem-augments" className="text-lg font-semibold">
          Augments
        </h2>
        <div className="flex items-center gap-3 text-xs text-fg-subtle">
          <span>
            {augments.every((a) => a.tier === null)
              ? 'Most picked first. Pick rate on the right.'
              : augments.some((a) => a.label)
                ? 'Tier: S+ is best, then S, A, B … Pick rate on the right.'
                : 'Tier: OP is best, then 1 to 5. Pick rate on the right.'}
          </span>
          {canExpand && (
            <button
              type="button"
              onClick={() => setShowAll((value) => !value)}
              className="rounded text-accent hover:text-accent-hover hover:underline focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
            >
              {showAll ? `Show top ${TOP}` : 'Show all'}
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-4 @3xl:grid-cols-3">
        {groups.map(({ rarity, total, shown }) => (
          <div key={rarity.id} className="overflow-hidden rounded-lg border border-line bg-surface">
            <h3
              className={`flex items-baseline justify-between px-4 py-3 text-xs font-semibold tracking-wide uppercase ${rarity.text}`}
            >
              {rarity.label}
              <span className="font-normal tracking-normal text-fg-subtle normal-case">
                {total}
              </span>
            </h3>
            {shown.length === 0 ? (
              <p className="px-4 pb-4 text-sm text-fg-subtle">No data.</p>
            ) : (
              <ul>
                {shown.map((a) => {
                  const name = names[a.id] || `Augment ${a.id}`
                  return (
                    <li
                      key={a.id}
                      className="flex items-center gap-3 border-t border-line/60 px-4 py-2"
                    >
                      <AugmentIcon id={a.id} rarity={a.rarity} name={name} className="size-8" />
                      <span className="min-w-0 flex-1 truncate text-sm text-fg-soft" title={name}>
                        {name}
                      </span>
                      {a.tier !== null && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[0.6875rem] font-semibold ${augmentTierClass(a.tier)}`}
                          title={a.label ? undefined : `Score ${a.score.toFixed(1)}`}
                        >
                          {a.label ?? augmentTierLabel(a.tier)}
                        </span>
                      )}
                      <span className="w-12 text-right text-xs text-fg-muted tabular-nums">
                        {percent(a.pickRate)}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
