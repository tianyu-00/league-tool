import { useEffect, useId, useRef, useState } from 'react'
import GameIcon from '@/components/GameIcon.jsx'
import { searchChampions } from '@/lib/mayhem.js'

const CONTROL =
  'h-9 w-full rounded-md border border-line-strong bg-raised px-3 text-sm text-fg placeholder:text-fg-subtle focus:border-accent focus:ring-1 focus:ring-accent focus:outline-none'

/**
 * A champion picker you can type into: the list narrows as you type (by name in the client's
 * language or the English key), arrow keys move, Enter picks, Escape closes. A combobox with a
 * listbox, so screen readers announce it.
 *
 * @param {{
 *   id: string,
 *   ids: number[],
 *   names: Record<number, string>,
 *   aliases: Record<number, string>,
 *   value: number | null,
 *   onChange: (id: number) => void,
 * }} props  ids: the champions to offer, in list order.
 */
export default function ChampionPicker({ id, ids, names, aliases, value, onChange }) {
  const listId = useId()
  const input = useRef(/** @type {HTMLInputElement | null} */ (null))
  const list = useRef(/** @type {HTMLUListElement | null} */ (null))
  // Set by the arrow keys: only then does the list scroll to the highlighted row. Scrolling for
  // the mouse (or on every render) would fight the player's own scrolling.
  const byKeyboard = useRef(false)
  // What the player is typing; null while they are not searching (the box then shows the pick).
  const [query, setQuery] = useState(/** @type {string | null} */ (null))
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  const matches = searchChampions(ids, names, aliases, query ?? '')
  const current = Math.min(active, Math.max(matches.length - 1, 0))
  const shown = query ?? (value ? (names[value] ?? '') : '')

  // Keep the highlighted row inside the list after an arrow key. Only the list moves: unlike
  // scrollIntoView, this never scrolls the page behind it.
  useEffect(() => {
    if (!byKeyboard.current || !open) return
    byKeyboard.current = false
    const box = list.current
    const row = /** @type {HTMLElement | null} */ (box?.children[current] ?? null)
    if (!box || !row) return
    if (row.offsetTop < box.scrollTop) box.scrollTop = row.offsetTop
    else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight
    }
  }, [current, open])

  /** @param {number} championId */
  function choose(championId) {
    onChange(championId)
    setQuery(null)
    setOpen(false)
  }

  /** @param {import('react').KeyboardEvent} event */
  function onKeyDown(event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) return setOpen(true)
      byKeyboard.current = true
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActive((current + step + matches.length) % Math.max(matches.length, 1))
    } else if (event.key === 'Enter') {
      if (open && matches[current] !== undefined) {
        event.preventDefault()
        choose(matches[current])
      }
    } else if (event.key === 'Escape') {
      if (open) event.stopPropagation()
      setQuery(null)
      setOpen(false)
    }
  }

  return (
    <div className="relative">
      <input
        ref={input}
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && matches.length > 0 ? `${listId}-${current}` : undefined}
        autoComplete="off"
        spellCheck={false}
        placeholder="Search champions…"
        value={shown}
        className={CONTROL}
        onFocus={(e) => {
          e.target.select()
          setOpen(true)
        }}
        onChange={(e) => {
          setQuery(e.target.value)
          setActive(0)
          setOpen(true)
        }}
        onBlur={() => {
          setQuery(null)
          setOpen(false)
        }}
        onKeyDown={onKeyDown}
      />
      {open && (
        <ul
          ref={list}
          id={listId}
          role="listbox"
          aria-label="Champions"
          className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-line-strong bg-surface py-1 shadow-lg"
        >
          {matches.length === 0 ? (
            <li className="px-3 py-2 text-sm text-fg-subtle">No champion matches.</li>
          ) : (
            matches.map((championId, i) => (
              <li
                key={championId}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={championId === value}
                // mousedown, not click: the input would lose focus and close the list first.
                onMouseDown={(e) => {
                  e.preventDefault()
                  choose(championId)
                }}
                onMouseMove={() => setActive(i)}
                className={`flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm ${
                  i === current ? 'bg-raised text-fg' : 'text-fg-soft'
                } ${championId === value ? 'font-semibold' : ''}`}
              >
                <GameIcon kind="champion" id={championId} className="size-6" />
                {names[championId]}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  )
}
