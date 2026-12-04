import { useState } from 'react'
import { RewardsIcon } from '@/components/icons.jsx'
import { useRewards } from '@/lib/hooks.js'

const BUTTON =
  'h-8 shrink-0 rounded-md border border-line-strong px-3 text-xs font-medium text-fg-soft hover:bg-raised hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40'
const PRIMARY =
  'h-8 shrink-0 rounded-md bg-accent px-4 text-xs font-medium text-on-accent hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40'

/** What can be claimed, in the order it is claimed (the event hub last: it often follows). */
const KINDS = [
  { id: 'grant', label: 'Rewards' },
  { id: 'mission', label: 'Missions' },
  { id: 'event', label: 'Event hub' },
]

/**
 * One thing waiting to be claimed, whatever its source. A row that offers more than can be taken
 * lists its options (`units`) to choose from; the others are claimed whole.
 *
 * @typedef {{ id: string, rewards: { name: string, quantity: number, icon: string | null }[] }} Unit
 * @typedef {{
 *   key: string, kind: 'grant' | 'mission' | 'event', id: string, title: string, meta: string,
 *   icon: string | null, units: Unit[], min: number, max: number, createdAt?: string | null,
 *   waiting?: { name: string, icon: string | null }[],
 * }} Row
 */

const wait = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** @param {{ icon: string | null }} props */
function RowIcon({ icon }) {
  return icon ? (
    <img src={icon} alt="" className="size-9 shrink-0 object-contain" />
  ) : (
    <span className="grid size-9 shrink-0 place-items-center rounded-md bg-raised text-fg-subtle">
      <RewardsIcon className="size-5" />
    </span>
  )
}

/** Rows from what the client reported. Rewards are oldest first. */
function toRows(/** @type {any} */ data) {
  /** @type {Row[]} */
  const grants = [...data.grants]
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
    .map((g) => ({
      key: `grant:${g.id}`,
      kind: 'grant',
      id: g.id,
      title: g.title,
      meta: g.createdAt ? `Received ${new Date(g.createdAt).toLocaleDateString()}` : 'Reward',
      icon: g.options[0]?.icon ?? null,
      units: g.options.map((o) => ({ id: o.id, rewards: [o] })),
      min: g.min,
      max: g.max,
    }))
  /** @type {Row[]} */
  const missions = data.missions.map((m) => ({
    key: `mission:${m.id}`,
    kind: 'mission',
    id: m.id,
    title: m.title,
    meta: 'Mission reward',
    icon: m.groups[0]?.rewards[0]?.icon ?? null,
    units: m.groups,
    min: 1,
    max: m.max,
  }))
  /** @type {Row[]} */
  const events = data.events.map((e) => ({
    key: `event:${e.id}`,
    kind: 'event',
    id: e.id,
    title: e.name,
    meta: `${e.count} reward${e.count === 1 ? '' : 's'} to claim`,
    icon: null,
    units: [],
    min: 0,
    max: 0,
    waiting: e.rewards,
  }))
  return [...grants, ...missions, ...events]
}

/** "Claimed 3 of 4." plus the first reason something was not. */
function summary(/** @type {{ ok: boolean, message?: string }[]} */ results) {
  const done = results.filter((r) => r.ok).length
  const why = results.find((r) => !r.ok)?.message
  return `Claimed ${done} of ${results.length}.${why ? ` ${why}` : ''}`
}

/** Everything the client holds for the player to claim, in one list. */
export default function RewardsPage() {
  const { data, loading, reload } = useRewards()
  const [filter, setFilter] = useState(/** @type {'all' | Row['kind']} */ ('all'))
  const [picked, setPicked] = useState(/** @type {Record<string, string[]>} */ ({}))
  const [working, setWorking] = useState(false)
  const [outcome, setOutcome] = useState('')

  if (!data && loading) return <p className="p-6 text-sm text-fg-subtle">Loading rewards…</p>
  if (!data?.ok) {
    return (
      <div className="mx-auto max-w-3xl space-y-3 p-6">
        <p className="text-sm text-fg-muted">
          {data?.error?.message ?? 'Log in to the League client to see your rewards.'}
        </p>
        <button type="button" onClick={reload} className={BUTTON}>
          Try again
        </button>
      </div>
    )
  }

  const rows = toRows(data)
  const shown = rows.filter((r) => filter === 'all' || r.kind === filter)
  const count = (/** @type {Row['kind']} */ kind) => rows.filter((r) => r.kind === kind).length
  const failed = data.failed.map(
    (part) => ({ grants: 'Rewards', missions: 'Missions', events: 'Event hub' })[part],
  )

  const mustChoose = (/** @type {Row} */ row) => row.units.length > row.max
  const chosen = (/** @type {Row} */ row) => picked[row.key] ?? []
  // Ready: needs no choice, or the choice is made.
  const ready = (/** @type {Row} */ row) =>
    !mustChoose(row) || (chosen(row).length >= row.min && chosen(row).length <= row.max)

  function choose(/** @type {Row} */ row, /** @type {string} */ unit) {
    const now = chosen(row)
    const next = now.includes(unit)
      ? now.filter((u) => u !== unit)
      : row.max === 1
        ? [unit]
        : now.length < row.max
          ? [...now, unit]
          : now
    setPicked({ ...picked, [row.key]: next })
  }

  /** Claims rows kind by kind, then reloads (the client updates its own lists slowly). */
  async function claim(/** @type {Row[]} */ list) {
    setWorking(true)
    setOutcome('')
    /** @type {{ ok: boolean, message?: string }[]} */
    const results = []
    let error = ''
    for (const { id: kind } of KINDS) {
      const items = list
        .filter((r) => r.kind === kind)
        .map((r) => ({ id: r.id, ...(mustChoose(r) ? { choices: chosen(r) } : {}) }))
      if (items.length === 0) continue
      // Claiming rewards can clear the event's too, which the client shows a moment later.
      if (kind === 'event' && results.length > 0) await wait(2000)
      const answer = await window.api.claimRewards({ kind, items })
      if (answer.ok) results.push(...answer.results)
      else error = answer.error.message
    }
    if (list.some((r) => r.kind === 'event')) await wait(results.length ? 1000 : 2000)
    setPicked({})
    reload()
    setOutcome(results.length ? summary(results) : error)
    setWorking(false)
  }

  const claimable = shown.filter(ready)
  const disabled = working || loading

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-6">
      <section className="space-y-3 rounded-lg border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="flex-1 text-sm font-semibold text-fg">
            Waiting for you <span className="font-normal text-fg-subtle">({rows.length})</span>
          </h1>
          <button type="button" onClick={reload} disabled={disabled} className={BUTTON}>
            Refresh
          </button>
          <button
            type="button"
            onClick={() => claim(claimable)}
            disabled={disabled || claimable.length === 0}
            className={PRIMARY}
          >
            {working ? 'Claiming…' : `Claim all${claimable.length ? ` (${claimable.length})` : ''}`}
          </button>
        </div>

        <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">
          {[
            { id: 'all', label: 'All', n: rows.length },
            ...KINDS.map((k) => ({ ...k, n: count(k.id) })),
          ].map((chip) => (
            <button
              key={chip.id}
              type="button"
              aria-pressed={filter === chip.id}
              onClick={() => setFilter(/** @type {any} */ (chip.id))}
              className={`flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none ${
                filter === chip.id
                  ? 'border-line-strong bg-raised text-fg'
                  : 'border-line text-fg-muted hover:bg-raised/60 hover:text-fg-soft'
              }`}
            >
              {chip.label}
              <span className="rounded-full bg-canvas px-1.5 text-[11px] text-fg-soft">
                {chip.n}
              </span>
            </button>
          ))}
        </div>

        {shown.length === 0 ? (
          <p className="py-8 text-center text-sm text-fg-subtle">
            {failed.length > 0 && filter === 'all'
              ? 'Could not load your rewards from the League client.'
              : 'Nothing to claim.'}
          </p>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-md border border-line">
            {shown.map((row) => (
              <li key={row.key} className="space-y-2 p-3">
                <div className="flex items-center gap-3">
                  <RowIcon icon={row.icon} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-fg">{row.title}</p>
                    <p className="text-xs text-fg-subtle">{row.meta}</p>
                  </div>
                  <span className="hidden rounded border border-line px-1.5 py-px text-[11px] tracking-wide text-fg-subtle uppercase sm:block">
                    {KINDS.find((k) => k.id === row.kind)?.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => claim([row])}
                    disabled={disabled || !ready(row)}
                    className={BUTTON}
                  >
                    Claim
                  </button>
                </div>
                {row.waiting && row.waiting.length > 0 && (
                  <div className="flex flex-wrap gap-x-4 gap-y-1 pl-12">
                    {row.waiting.map((r, i) => (
                      <span key={i} className="flex items-center gap-2 text-xs text-fg-muted">
                        {r.icon && <img src={r.icon} alt="" className="size-6 object-contain" />}
                        {r.name}
                      </span>
                    ))}
                  </div>
                )}
                {mustChoose(row) && (
                  <div className="space-y-1.5 pl-12">
                    <p className="text-xs text-fg-subtle">
                      Choose {row.max === 1 ? 'one' : `up to ${row.max}`}:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {row.units.map((unit) => (
                        <button
                          key={unit.id}
                          type="button"
                          aria-pressed={chosen(row).includes(unit.id)}
                          onClick={() => choose(row, unit.id)}
                          className={`flex flex-wrap items-center gap-x-3 rounded-md border px-2.5 py-1.5 text-xs text-fg-muted focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none ${
                            chosen(row).includes(unit.id)
                              ? 'border-accent bg-raised text-fg'
                              : 'border-line hover:bg-raised/60'
                          }`}
                        >
                          {unit.rewards.map((r, i) => (
                            <span key={i} className="flex items-center gap-2">
                              {r.icon && (
                                <img src={r.icon} alt="" className="size-6 object-contain" />
                              )}
                              {r.name}
                            </span>
                          ))}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        {rows.some((r) => r.kind === 'event') && rows.some((r) => r.kind === 'grant') && (
          <p className="text-xs text-fg-subtle">
            Event hub claims all of its rewards at once. They are the same as the Rewards above, so
            to claim them one by one, use those rows.
          </p>
        )}
        {failed.length > 0 && rows.length > 0 && (
          <p className="text-xs text-warn">Could not load: {failed.join(', ')}.</p>
        )}
        {outcome && (
          <p role="status" className="text-xs text-fg-muted">
            {outcome}
          </p>
        )}
      </section>
    </div>
  )
}
