import AugmentIcon from '@/components/AugmentIcon.jsx'
import ExternalLink from '@/components/ExternalLink.jsx'
import { useAugmentRarities, useGameNames } from '@/lib/hooks.js'
import { comboTag, sortCombos } from '@/lib/mayhem.js'

/**
 * A champion's curated augment combos (arammayhem.com), best-regarded first.
 *
 * @param {{ combos: { id: number, augmentIds: number[], tags: string[], url: string | null, note?: string | null, rating?: string | null }[] }} props
 */
export default function ComboList({ combos }) {
  const names = useGameNames('augment')
  const rarities = useAugmentRarities()

  return (
    <section aria-labelledby="mayhem-combos" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="mayhem-combos" className="text-lg font-semibold">
          Combos
        </h2>
      </div>

      {combos.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line-strong p-4 text-sm text-fg-subtle">
          No curated combos for this champion.
        </p>
      ) : (
        <ul className="space-y-2">
          {sortCombos(combos).map((combo) => (
            <li
              key={combo.id}
              className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 rounded-lg border border-line bg-surface p-4"
            >
              <div className="min-w-0 flex-1 space-y-2">
                {(combo.tags.length > 0 || combo.rating) && (
                  <div className="flex flex-wrap gap-2">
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
          ))}
        </ul>
      )}
    </section>
  )
}
