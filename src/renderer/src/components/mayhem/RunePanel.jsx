import { useState } from 'react'
import GameIcon from '@/components/GameIcon.jsx'
import Panel from '@/components/Panel.jsx'
import { useGameNames } from '@/lib/hooks.js'
import { percent } from '@/lib/mayhem.js'

/**
 * @typedef {{
 *   primaryStyleId: number,
 *   subStyleId: number,
 *   perkIds: number[],
 *   games: number,
 *   pickRate: number,
 *   winRate: number | null,
 * }} RunePage
 */

/** Rune pages shown before "Show all". */
const FIRST = 3

/**
 * A champion's most played rune pages (OP.GG): the two trees, the four runes of the first, the two
 * of the second and the three shards. In a champion select of this mode each page has a button
 * that puts it in the League client (in the app's own rune page).
 *
 * @param {{
 *   championId: number,
 *   pages: RunePage[],
 *   request: { mode: 'aram' | 'rift' | 'urf', position: string | null },
 *   canApply: boolean,
 * }} props
 */
export default function RunePanel({ championId, pages, request, canApply }) {
  const names = useGameNames('rune')
  const [all, setAll] = useState(false)
  // Which page was set (or refused), so the answer shows on its own row.
  const [last, setLast] = useState(
    /** @type {{ championId: number, index: number, ok: boolean, text: string } | null} */ (null),
  )
  const [busy, setBusy] = useState(false)

  /** @param {number} index */
  async function use(index) {
    setBusy(true)
    const result = await window.api.importRunes(championId, { ...request, index })
    setBusy(false)
    setLast({
      championId,
      index,
      ok: result.ok,
      text: result.ok ? 'Set' : result.error.message,
    })
  }

  if (pages.length === 0) return null
  const shown = all ? pages : pages.slice(0, FIRST)
  return (
    <Panel
      title="Runes"
      note={
        pages.length > FIRST && (
          <button
            type="button"
            aria-expanded={all}
            onClick={() => setAll((value) => !value)}
            className="rounded text-accent hover:text-accent-hover hover:underline focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
          >
            {all ? 'Show less' : `Show all ${pages.length}`}
          </button>
        )
      }
    >
      <ul className="space-y-3">
        {shown.map((page, index) => {
          const [main, second, shards] = [
            page.perkIds.slice(0, 4),
            page.perkIds.slice(4, 6),
            page.perkIds.slice(6, 9),
          ]
          const mine = last?.championId === championId && last.index === index ? last : null
          return (
            <li
              key={`${index}-${page.perkIds.join('-')}`}
              className="flex flex-wrap items-center gap-x-4 gap-y-2"
            >
              <div className="flex items-center gap-1">
                <GameIcon
                  kind="rune-style"
                  id={page.primaryStyleId}
                  className="size-6 p-0.5"
                  rounded="rounded-full"
                />
                {main.map((id, i) => (
                  <GameIcon
                    key={id}
                    kind="rune"
                    id={id}
                    title={names[id]}
                    className={i === 0 ? 'size-9' : 'size-7'}
                    rounded="rounded-full"
                  />
                ))}
              </div>
              <div className="flex items-center gap-1">
                <GameIcon
                  kind="rune-style"
                  id={page.subStyleId}
                  className="size-6 p-0.5"
                  rounded="rounded-full"
                />
                {second.map((id) => (
                  <GameIcon
                    key={id}
                    kind="rune"
                    id={id}
                    title={names[id]}
                    className="size-7"
                    rounded="rounded-full"
                  />
                ))}
              </div>
              <div className="flex items-center gap-1">
                {shards.map((id, i) => (
                  <GameIcon
                    key={`${i}-${id}`}
                    kind="rune"
                    id={id}
                    title={names[id]}
                    className="size-5"
                    rounded="rounded-full"
                  />
                ))}
              </div>
              <span className="text-xs text-fg-muted tabular-nums">
                {percent(page.pickRate)} picked · {percent(page.winRate)} win
              </span>
              {canApply && (
                <span className="ml-auto flex items-center gap-2">
                  {mine && (
                    <span
                      role={mine.ok ? 'status' : 'alert'}
                      className={`text-xs ${mine.ok ? 'text-ok' : 'text-danger'}`}
                    >
                      {mine.text}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => use(index)}
                    className="h-7 rounded-md border border-line-strong px-3 text-xs font-medium text-fg-soft hover:bg-raised hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Use
                  </button>
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}
