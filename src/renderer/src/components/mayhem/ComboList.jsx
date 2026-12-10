import { useState } from 'react'
import AugmentIcon from '@/components/AugmentIcon.jsx'
import ExternalLink from '@/components/ExternalLink.jsx'
import { useAugmentRarities, useGameNames } from '@/lib/hooks.js'
import { comboTag, sortCombos } from '@/lib/mayhem.js'

const COMMUNITY_SHOWN = 6

/**
 * @typedef {{ id: number | string, source?: 'curated' | 'community', title?: string | null, upvotes?: number, augmentIds: number[], tags: string[], url: string | null, note?: string | null, rating?: string | null }} Combo
 */

/**
 * A champion's augment combos (arammayhem.com): the curated ones, best-regarded first, then the
 * ones players submitted, most upvoted first.
 *
 * @param {{ combos: Combo[] }} props
 */
export default function ComboList({ combos }) {
  const [all, setAll] = useState(false)
  const curated = sortCombos(combos.filter((c) => c.source !== 'community'))
  const community = combos.filter((c) => c.source === 'community')
  const communityShown = all ? community : community.slice(0, COMMUNITY_SHOWN)

  return (
    <section aria-labelledby="mayhem-combos" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="mayhem-combos" className="text-lg font-semibold">
          Combos
        </h2>
      </div>

      {curated.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line-strong p-4 text-sm text-fg-subtle">
          No curated combos for this champion.
        </p>
      ) : (
        <ul className="space-y-2">
          {curated.map((combo) => (
            <ComboItem key={combo.id} combo={combo} />
          ))}
        </ul>
      )}

      {community.length > 0 && (
        <div className="space-y-2 pt-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h3 className="text-sm font-semibold text-fg-soft">
              Community combos
              <span className="ml-2 text-xs font-normal text-fg-subtle">
                submitted by players, most upvoted first
              </span>
            </h3>
            {community.length > COMMUNITY_SHOWN && (
              <button
                type="button"
                onClick={() => setAll((value) => !value)}
                className="text-xs font-medium text-accent hover:underline"
              >
                {all ? 'Show fewer' : `Show all ${community.length}`}
              </button>
            )}
          </div>
          <ul className="space-y-2">
            {communityShown.map((combo) => (
              <ComboItem key={combo.id} combo={combo} />
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

/** @param {{ combo: Combo }} props */
function ComboItem({ combo }) {
  const names = useGameNames('augment')
  const rarities = useAugmentRarities()
  const community = combo.source === 'community'
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 rounded-lg border border-line bg-surface p-4">
      <div className="min-w-0 flex-1 space-y-2">
        {(community || combo.tags.length > 0 || combo.rating) && (
          <div className="flex flex-wrap items-center gap-2">
            {community && (
              <>
                <span className="rounded bg-accent/20 px-1.5 py-0.5 text-[0.6875rem] font-medium text-accent">
                  Community
                </span>
                {combo.title && <span className="text-sm font-medium">{combo.title}</span>}
                <span className="text-xs text-fg-subtle tabular-nums">▲ {combo.upvotes ?? 0}</span>
              </>
            )}
            {combo.rating && (
              <span className="rounded bg-raised px-1.5 py-0.5 text-[0.6875rem] font-medium text-fg-soft">
                Rating {combo.rating}
              </span>
            )}
            {combo.tags.map((tag) => {
              const { label, className } = comboTag(tag)
              return (
                <span
                  key={tag}
                  className={`rounded px-1.5 py-0.5 text-[0.6875rem] font-medium ${className}`}
                >
                  {label}
                </span>
              )
            })}
          </div>
        )}
        <ul className="flex flex-wrap gap-2">
          {combo.augmentIds.map((id) => {
            const name = names[id] || `Augment ${id}`
            return (
              <li
                key={id}
                className="flex items-center gap-2 rounded-md bg-raised py-1 pr-2.5 pl-1 text-xs text-fg-soft"
              >
                <AugmentIcon id={id} rarity={rarities[id]} name={name} className="size-6" />
                {name}
              </li>
            )
          })}
        </ul>
        {combo.note && <p className="text-sm text-fg-muted">{combo.note}</p>}
      </div>
      {combo.url && (
        <ExternalLink href={combo.url} className="shrink-0 text-xs">
          View on arammayhem.com ↗
        </ExternalLink>
      )}
    </li>
  )
}
