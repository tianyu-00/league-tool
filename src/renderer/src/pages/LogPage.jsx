import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useDebugLog } from '@/lib/hooks.js'
import { SOURCES, clockTime, entriesToText, filterEntries, sourceLabel } from '@/lib/log.js'

/** How many matching entries are drawn: a longer list would slow the page, the copy has them all. */
const SHOWN = 500

const BUTTON =
  'h-8 shrink-0 rounded-md border border-line-strong px-3 text-xs font-medium text-fg-soft hover:bg-raised hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40'

/** The colour of a source's chip (whole class names, so Tailwind finds them). */
const SOURCE_CLASS = {
  lcu: 'bg-accent/15 text-accent',
  'lcu-event': 'bg-tier-platinum/15 text-tier-platinum',
  auto: 'bg-ok/15 text-ok',
  ipc: 'bg-tier-master/15 text-tier-master',
  remote: 'bg-tier-gold/15 text-tier-gold',
  app: 'bg-raised text-fg-soft',
}

/** @param {{ entry: import('@/lib/log.js').LogEntry }} props */
function Row({ entry }) {
  const [open, setOpen] = useState(false)
  const hasData = entry.data !== undefined
  const tone =
    entry.level === 'error' ? 'text-danger' : entry.level === 'warn' ? 'text-warn' : 'text-fg-soft'
  return (
    <li className="border-b border-line last:border-b-0">
      <button
        type="button"
        onClick={() => hasData && setOpen((value) => !value)}
        aria-expanded={hasData ? open : undefined}
        disabled={!hasData}
        className="flex w-full items-baseline gap-2 px-3 py-1 text-left font-mono text-xs hover:bg-raised/50 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-default disabled:hover:bg-transparent"
      >
        <span className="w-3 shrink-0 text-fg-faint" aria-hidden="true">
          {hasData ? (open ? '▾' : '▸') : ''}
        </span>
        <span className="shrink-0 text-fg-subtle tabular-nums">{clockTime(entry.at)}</span>
        <span
          className={`w-20 shrink-0 rounded px-1.5 py-px text-center text-[0.6875rem] font-medium ${SOURCE_CLASS[entry.source] ?? SOURCE_CLASS.app}`}
        >
          {sourceLabel(entry.source)}
        </span>
        <span className={`min-w-0 flex-1 break-all ${tone}`}>{entry.message}</span>
      </button>
      {open && hasData && (
        <pre className="mx-3 mb-2 ml-[7.75rem] max-h-80 overflow-auto rounded-md border border-line bg-canvas p-2 font-mono text-[0.6875rem] leading-snug whitespace-pre-wrap text-fg-muted select-text">
          {JSON.stringify(entry.data, null, 2)}
        </pre>
      )}
    </li>
  )
}

/**
 * The debug log: what the app sent and received, and why the automations acted, while debug mode is
 * on. Console style (oldest at the top, following the newest), with filters, a search, pause, copy
 * and clear. Debug mode is switched here too.
 *
 * @param {{
 *   debugMode: boolean,
 *   onDebugMode: (on: boolean) => void,
 * }} props
 */
export default function LogPage({ debugMode, onDebugMode }) {
  const { entries, clear } = useDebugLog()
  const [sources, setSources] = useState(/** @type {Set<string>} */ (new Set()))
  const [level, setLevel] = useState(/** @type {'all' | 'warn' | 'error'} */ ('all'))
  const [text, setText] = useState('')
  // Paused: the list stays as it was when paused, while the log goes on.
  const [frozen, setFrozen] = useState(
    /** @type {import('@/lib/log.js').LogEntry[] | null} */ (null),
  )
  const [copied, setCopied] = useState('')
  const [folderError, setFolderError] = useState('')
  const box = useRef(/** @type {HTMLDivElement | null} */ (null))
  const atBottom = useRef(true)

  const shown = frozen ?? entries
  const matching = useMemo(
    () => filterEntries(shown, { sources, level, text }),
    [shown, sources, level, text],
  )
  const visible = matching.length > SHOWN ? matching.slice(matching.length - SHOWN) : matching
  const counts = useMemo(() => {
    /** @type {Record<string, number>} */
    const by = {}
    for (const entry of shown) by[entry.source] = (by[entry.source] ?? 0) + 1
    return by
  }, [shown])

  // Follow the newest entry, unless the reader scrolled up (or paused).
  useLayoutEffect(() => {
    const el = box.current
    if (el && atBottom.current && !frozen) el.scrollTop = el.scrollHeight
  }, [visible, frozen])

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(''), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  function toggleSource(/** @type {string} */ id) {
    const next = new Set(sources)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSources(next)
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(entriesToText(matching))
      setCopied(`Copied ${matching.length} entries`)
    } catch {
      setCopied('Could not copy')
    }
  }

  const [sampleNote, setSampleNote] = useState('')
  async function loadSample() {
    setSampleNote('Loading your last game…')
    const result = await window.api.loadSampleGame()
    setSampleNote(
      result.ok
        ? 'Loaded. Look at Champion info, Current match and Post-game.'
        : (result.error ?? 'Could not load the game.'),
    )
  }

  async function openFolder() {
    setFolderError(await window.api.openLogFolder())
  }

  return (
    <div className="mx-auto w-full max-w-[82rem] space-y-4 p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Log</h1>
          <p className="text-sm text-fg-muted">What the app sent and received, and why it acted.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {debugMode && (
            <button
              type="button"
              onClick={loadSample}
              title="Fills Champion info, Current match and Post-game with your last finished game, to look at them without playing"
              className="rounded-md border border-line-strong px-3 py-2 text-sm font-medium text-fg-soft hover:bg-raised/60 hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
            >
              Load sample game
            </button>
          )}
          <label className="flex cursor-pointer items-center gap-3 rounded-md border border-line bg-surface px-3 py-2 text-sm text-fg-soft">
            <input
              type="checkbox"
              role="switch"
              checked={debugMode}
              onChange={(e) => onDebugMode(e.target.checked)}
            />
            Debug mode
          </label>
        </div>
      </div>
      {sampleNote && (
        <p role="status" className="text-right text-xs text-fg-muted">
          {sampleNote}
        </p>
      )}

      {debugMode ? (
        <p className="rounded-md border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-fg-soft">
          Recording. The log holds names, ids and the data the League client and the servers sent,
          with passwords and tokens hidden. It stays on this computer; check it before you share it.
        </p>
      ) : (
        <p className="rounded-md border border-line bg-surface px-3 py-2 text-xs text-fg-muted">
          Debug mode is off, so nothing is recorded. Switch it on to record what the app sends to
          and gets from the League client and the servers, and why each automation acts.
        </p>
      )}

      <div className="space-y-3 rounded-lg border border-line bg-surface p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Sources" className="flex flex-wrap gap-1.5">
            {SOURCES.map((source) => (
              <button
                key={source.id}
                type="button"
                title={source.hint}
                aria-pressed={sources.has(source.id)}
                onClick={() => toggleSource(source.id)}
                className={`flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none ${
                  sources.has(source.id)
                    ? 'border-line-strong bg-raised text-fg'
                    : 'border-line text-fg-muted hover:bg-raised/60 hover:text-fg-soft'
                }`}
              >
                {source.label}
                <span className="rounded-full bg-canvas px-1.5 text-[0.6875rem] text-fg-soft tabular-nums">
                  {counts[source.id] ?? 0}
                </span>
              </button>
            ))}
          </div>
          <span className="flex-1" />
          <select
            aria-label="Level"
            value={level}
            onChange={(e) => setLevel(/** @type {any} */ (e.target.value))}
            className="h-8 rounded-md border border-line-strong bg-raised px-2 text-xs text-fg focus:border-accent focus:outline-none"
          >
            <option value="all">All levels</option>
            <option value="warn">Warnings and errors</option>
            <option value="error">Errors only</option>
          </select>
          <input
            type="search"
            aria-label="Search the log"
            placeholder="Search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="h-8 w-44 rounded-md border border-line-strong bg-raised px-3 text-xs text-fg placeholder:text-fg-faint focus:border-accent focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFrozen(frozen ? null : entries)}
            aria-pressed={frozen !== null}
            className={BUTTON}
          >
            {frozen ? 'Resume' : 'Pause'}
          </button>
          <button type="button" onClick={copy} disabled={matching.length === 0} className={BUTTON}>
            Copy
          </button>
          <button type="button" onClick={clear} disabled={entries.length === 0} className={BUTTON}>
            Clear
          </button>
          <button type="button" onClick={openFolder} className={BUTTON}>
            Open folder
          </button>
          <span role="status" className="text-xs text-fg-subtle">
            {copied ||
              folderError ||
              (frozen ? 'Paused. The log is still recording.' : `${matching.length} entries`)}
          </span>
        </div>
      </div>

      <div
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
        }}
        className="h-[28rem] overflow-auto rounded-lg border border-line bg-surface"
      >
        {visible.length === 0 ? (
          <p className="p-6 text-center text-sm text-fg-subtle">
            {entries.length === 0
              ? debugMode
                ? 'Nothing yet. Entries appear here as the app talks to the League client.'
                : 'Nothing recorded.'
              : 'No entry matches the filters.'}
          </p>
        ) : (
          <>
            {matching.length > SHOWN && (
              <p className="border-b border-line px-3 py-1 text-xs text-fg-subtle">
                Showing the latest {SHOWN} of {matching.length}. Copy has all of them.
              </p>
            )}
            <ul>
              {visible.map((entry) => (
                <Row key={entry.id} entry={entry} />
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}
