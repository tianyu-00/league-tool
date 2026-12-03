import { useEffect, useRef, useState } from 'react'
import { labelsFit, minuteTicks, nearestIndex, niceAxis } from '@/lib/chart.js'

// Whole class names, so Tailwind finds them. One colour per kind of series, always the same.
const COLOUR = {
  you: { stroke: 'stroke-series-you', fill: 'fill-series-you', bg: 'bg-series-you' },
  team: { stroke: 'stroke-series-team', fill: 'fill-series-team', bg: 'bg-series-team' },
  enemy: { stroke: 'stroke-series-enemy', fill: 'fill-series-enemy', bg: 'bg-series-enemy' },
}

const HEIGHT = 280
const MARGIN = { top: 14, right: 64, bottom: 30, left: 48 }

/**
 * @typedef {{ id: 'you' | 'team' | 'enemy', label: string, values: number[] }} ChartSeries
 */

/**
 * A line chart of values over the game's time: one 2px line per series, a crosshair that snaps to
 * the nearest minute with one tooltip for every series, a legend (for two or more series) and the
 * same numbers as a table.
 *
 * @param {{
 *   times: number[],
 *   series: ChartSeries[],
 *   label: string,
 *   format?: (value: number) => string,
 * }} props  times: seconds. label: what is plotted, for screen readers and the table.
 */
export default function LineChart({ times, series, label, format = (v) => String(Math.round(v)) }) {
  const box = useRef(/** @type {HTMLDivElement | null} */ (null))
  const [width, setWidth] = useState(640)
  const [hover, setHover] = useState(/** @type {number | null} */ (null))
  useEffect(() => {
    const el = box.current
    if (!el) return
    const watch = new ResizeObserver(() => setWidth(Math.max(320, el.clientWidth)))
    watch.observe(el)
    setWidth(Math.max(320, el.clientWidth))
    return () => watch.disconnect()
  }, [])

  const end = times.at(-1) ?? 1
  const top = Math.max(...series.flatMap((s) => s.values), 0)
  const axis = niceAxis(top)
  const plotW = width - MARGIN.left - MARGIN.right
  const plotH = HEIGHT - MARGIN.top - MARGIN.bottom
  const x = (/** @type {number} */ t) => MARGIN.left + (end > 0 ? (t / end) * plotW : 0)
  const y = (/** @type {number} */ v) => MARGIN.top + plotH - (v / axis.max) * plotH
  const path = (/** @type {number[]} */ values) =>
    values
      .map((v, i) => `${i === 0 ? 'M' : 'L'}${x(times[i]).toFixed(1)} ${y(v).toFixed(1)}`)
      .join(' ')

  const last = times.length - 1
  // The values at the end are written beside the lines when they stay apart; else the legend and
  // the tooltip carry them.
  const endLabels = labelsFit(
    series.map((s) => y(s.values[last])),
    14,
  )

  /** @param {import('react').PointerEvent<SVGRectElement>} event */
  function onMove(event) {
    const rect = event.currentTarget.getBoundingClientRect()
    const t = ((event.clientX - rect.left) / rect.width) * end
    setHover(nearestIndex(times, t))
  }
  /** @param {import('react').KeyboardEvent} event */
  function onKey(event) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const step = event.key === 'ArrowRight' ? 1 : -1
    setHover((h) => Math.min(last, Math.max(0, (h ?? (step > 0 ? -1 : last + 1)) + step)))
  }

  const tipLeft = hover === null ? 0 : x(times[hover])
  const minutes = (/** @type {number} */ s) =>
    `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

  return (
    <div>
      {series.length > 1 && (
        <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-fg-muted">
          {series.map((s) => (
            <li key={s.id} className="flex items-center gap-2">
              <span className={`h-0.5 w-4 rounded-full ${COLOUR[s.id].bg}`} aria-hidden="true" />
              {s.label}
            </li>
          ))}
        </ul>
      )}

      <div ref={box} className="relative">
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={`${label} over time. ${series.map((s) => `${s.label} ends at ${format(s.values[last])}`).join('; ')}.`}
          tabIndex={0}
          onKeyDown={onKey}
          onBlur={() => setHover(null)}
          onPointerLeave={() => setHover(null)}
          className="block max-w-full rounded focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
        >
          {axis.ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={MARGIN.left}
                x2={width - MARGIN.right}
                y1={y(tick)}
                y2={y(tick)}
                className={tick === 0 ? 'stroke-line-strong' : 'stroke-line'}
                strokeWidth="1"
              />
              <text
                x={MARGIN.left - 8}
                y={y(tick)}
                textAnchor="end"
                dominantBaseline="middle"
                className="fill-fg-subtle text-[11px]"
              >
                {format(tick)}
              </text>
            </g>
          ))}
          {minuteTicks(end).map((t) => (
            <text
              key={t}
              x={x(t)}
              y={HEIGHT - 8}
              textAnchor="middle"
              className="fill-fg-subtle text-[11px]"
            >
              {t / 60}m
            </text>
          ))}

          {series.map((s) => (
            <path
              key={s.id}
              d={path(s.values)}
              fill="none"
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              className={COLOUR[s.id].stroke}
            />
          ))}

          {hover !== null && (
            <line
              x1={tipLeft}
              x2={tipLeft}
              y1={MARGIN.top}
              y2={MARGIN.top + plotH}
              className="stroke-fg-faint"
              strokeWidth="1"
            />
          )}
          {series.map((s) => {
            const i = hover ?? last
            return (
              <circle
                key={s.id}
                cx={x(times[i])}
                cy={y(s.values[i])}
                r="4"
                strokeWidth="2"
                className={`${COLOUR[s.id].fill} stroke-surface`}
              />
            )
          })}
          {hover === null &&
            endLabels &&
            series.map((s) => (
              <text
                key={s.id}
                x={x(times[last]) + 10}
                y={y(s.values[last])}
                dominantBaseline="middle"
                className="fill-fg-soft text-[11px]"
              >
                {format(s.values[last])}
              </text>
            ))}

          {/* The pointer target covers the whole plot, not just the lines. */}
          <rect
            x={MARGIN.left}
            y={MARGIN.top}
            width={plotW}
            height={plotH}
            fill="transparent"
            onPointerMove={onMove}
          />
        </svg>

        {hover !== null && (
          <div
            className="pointer-events-none absolute top-2 z-10 min-w-36 rounded-md border border-line-strong bg-raised px-3 py-2 text-xs shadow-lg"
            style={{
              left: tipLeft > width / 2 ? tipLeft - 12 : tipLeft + 12,
              transform: tipLeft > width / 2 ? 'translateX(-100%)' : undefined,
            }}
          >
            <div className="mb-1 text-fg-subtle">{minutes(times[hover])}</div>
            {series.map((s) => (
              <div key={s.id} className="flex items-center gap-2">
                <span className={`h-0.5 w-3 rounded-full ${COLOUR[s.id].bg}`} aria-hidden="true" />
                <span className="font-semibold text-fg tabular-nums">
                  {format(s.values[hover])}
                </span>
                <span className="text-fg-muted">{s.label}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <details className="mt-2 text-xs text-fg-muted">
        <summary className="w-fit cursor-pointer rounded hover:text-fg-soft focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none">
          Show as a table
        </summary>
        <div className="mt-2 max-h-56 overflow-auto rounded border border-line">
          <table className="w-full text-right tabular-nums">
            <caption className="sr-only">{label} by minute</caption>
            <thead className="sticky top-0 bg-surface text-fg-subtle">
              <tr>
                <th scope="col" className="px-3 py-1.5 text-left font-medium">
                  Time
                </th>
                {series.map((s) => (
                  <th key={s.id} scope="col" className="px-3 py-1.5 font-medium">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {times.map((t, i) => (
                <tr key={t} className="border-t border-line/60">
                  <th scope="row" className="px-3 py-1 text-left font-normal">
                    {minutes(t)}
                  </th>
                  {series.map((s) => (
                    <td key={s.id} className="px-3 py-1 text-fg-soft">
                      {format(s.values[i])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}
