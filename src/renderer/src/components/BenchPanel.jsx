import { useState } from 'react'
import GameIcon from '@/components/GameIcon.jsx'
import Panel from '@/components/Panel.jsx'
import { useChampSelect, useGameNames, useMayhemTiers } from '@/lib/hooks.js'
import { augmentTierClass, augmentTierLabel } from '@/lib/mayhem.js'

/**
 * One champion: you, or one on the bench with its Swap button.
 *
 * @param {{
 *   id: number, name: string | undefined, tier?: number, you?: boolean, label?: 'Swap' | 'Pick',
 *   busyLabel?: string,
 *   pending?: boolean, disabled?: boolean, onSwap?: () => void,
 * }} props
 */
function BenchCard({
  id,
  name,
  tier,
  you = false,
  label = 'Swap',
  busyLabel = 'Swapping…',
  pending = false,
  disabled = false,
  onSwap,
}) {
  return (
    <li className="flex min-w-0 items-center gap-3 rounded-md border border-line bg-canvas p-2.5">
      <GameIcon kind="champion" id={id} title={name} className="size-12" rounded="rounded-md" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-fg">{name ?? 'Champion'}</p>
        <p className="flex items-center gap-1.5 text-xs text-fg-subtle">
          {you ? 'You' : label === 'Pick' ? 'On offer' : 'Bench'}
          {tier !== undefined && (
            <span
              title="Tier on the Mayhem tier list"
              className={`rounded px-1.5 py-px text-[11px] font-semibold ${augmentTierClass(tier)}`}
            >
              {tier === 0 ? 'OP' : `Tier ${augmentTierLabel(tier)}`}
            </span>
          )}
        </p>
      </div>
      {!you && (
        <button
          type="button"
          onClick={onSwap}
          disabled={disabled}
          className="h-8 shrink-0 rounded-md bg-accent px-3 text-xs font-medium text-on-accent hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
        >
          {pending ? busyLabel : label}
        </button>
      )}
    </li>
  )
}

/**
 * The champion choice of an ARAM or ARAM: Mayhem champion select. At the start, the few champions
 * the client offers, each with a Pick button; after that, the bench: your champion and the ones
 * you can swap to, each with a Swap button. Nothing is chosen or swapped by itself. In Mayhem each champion shows its tier
 * from the Mayhem tier list. Nothing is shown outside a champion select with a bench.
 */
export default function BenchPanel() {
  const champSelect = useChampSelect()
  const names = useGameNames('champion')
  const tiers = useMayhemTiers()
  // The champion being swapped to, until the client's answer, and a refusal to show.
  const [pending, setPending] = useState(/** @type {number | null} */ (null))
  const [problem, setProblem] = useState('')

  if (!champSelect.active || !champSelect.benchEnabled) return null
  const offered = champSelect.pickPending && champSelect.choices.length > 0

  const tierOf = (/** @type {number} */ id) =>
    champSelect.mayhem ? tiers?.find((t) => t.championId === id)?.tier : undefined
  const over = champSelect.phase === 'GAME_STARTING'

  async function swap(/** @type {number} */ id) {
    setPending(id)
    setProblem('')
    const result = await (offered ? window.api.pickChampion(id) : window.api.swapBench(id))
    if (!result.ok) setProblem(result.error.message)
    setPending(null)
  }

  if (offered) {
    return (
      <Panel title="Choose your champion" note="The champions the client offers">
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-2">
          {champSelect.choices.map((id) => (
            <BenchCard
              key={id}
              id={id}
              name={names[id]}
              tier={tierOf(id)}
              label="Pick"
              busyLabel="Picking…"
              pending={pending === id}
              disabled={pending !== null || over}
              onSwap={() => swap(id)}
            />
          ))}
        </ul>
        {problem && (
          <p role="status" className="text-xs text-danger">
            {problem}
          </p>
        )}
      </Panel>
    )
  }

  return (
    <Panel title="Bench" note="Swap with a champion on the bench">
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-2">
        {champSelect.championId !== null && (
          <BenchCard
            id={champSelect.championId}
            name={names[champSelect.championId]}
            tier={tierOf(champSelect.championId)}
            you
          />
        )}
        {champSelect.bench.map((id) => (
          <BenchCard
            key={id}
            id={id}
            name={names[id]}
            tier={tierOf(id)}
            pending={pending === id}
            disabled={pending !== null || over}
            onSwap={() => swap(id)}
          />
        ))}
      </ul>
      {champSelect.bench.length === 0 && (
        <p className="text-xs text-fg-subtle">The bench is empty right now.</p>
      )}
      {problem && (
        <p role="status" className="text-xs text-danger">
          {problem}
        </p>
      )}
    </Panel>
  )
}
