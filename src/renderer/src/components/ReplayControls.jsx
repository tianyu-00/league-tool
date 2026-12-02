import { useEffect, useState } from 'react'
import { DownloadIcon, FolderIcon, PlayIcon } from './icons.jsx'

/**
 * @typedef {import('./GameRow.types.js').Game} Game
 * @typedef {{ gameId: number, state: string, progress: number | null }} Replay
 * @typedef {'disabled' | 'in-game' | 'patching' | null} ReplayBlock
 */

/** Plain-language text for replay states without an action. */
const UNAVAILABLE = {
  incompatible: 'Replay is from an older patch',
  missingOrExpired: 'Replay has expired',
  lost: 'Replay has expired',
  unsupported: 'No replay for this mode',
  maxLimitReached: 'Replay folder is full',
  error: 'Replay unavailable',
}

const BLOCKED = {
  disabled: 'Replays are turned off in the League client',
  'in-game': 'Replays cannot be watched while a game or replay is running',
  patching: 'Replays are unavailable while the client updates',
}

/** Icon button; `aria-disabled` rather than `disabled` so the tooltip still says why. */
const iconButtonClass =
  'flex size-7 items-center justify-center rounded-md text-fg-muted hover:bg-raised hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:hover:bg-transparent aria-disabled:hover:text-fg-muted'

/**
 * @param {{ label: string, title?: string, disabled?: boolean, onClick: () => void,
 *   children: import('react').ReactNode }} props  title: tooltip, when it differs from the label.
 */
function IconButton({ label, title = label, disabled = false, onClick, children }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title}
      aria-disabled={disabled || undefined}
      onClick={() => !disabled && onClick()}
      className={iconButtonClass}
    >
      {children}
    </button>
  )
}

/**
 * A game's replay, through the League client: download it (with progress), watch it, or why
 * neither is possible, plus a button that opens the replay folder. Asks the client when shown and
 * follows its updates while the detail is open.
 *
 * @param {{ game: Game }} props
 */
export default function ReplayControls({ game }) {
  const [replay, setReplay] = useState(/** @type {Replay | null} */ (null))
  const [block, setBlock] = useState(/** @type {ReplayBlock} */ (null))
  const [error, setError] = useState(/** @type {string | null} */ (null))
  const [busy, setBusy] = useState(false)
  const { gameId, gameVersion, gameType, queueId, endedAt } = game

  useEffect(() => {
    let active = true
    window.api.getReplay({ gameId, gameVersion, gameType, queueId, endedAt }).then((result) => {
      if (!active) return
      if (result.ok) {
        setReplay(result.replay)
        setBlock(result.block)
      } else setError(result.error.message)
    })
    const stop = window.api.onReplayChange((next) => {
      if (next.gameId === gameId) setReplay(next)
    })
    return () => {
      active = false
      stop()
    }
  }, [gameId, gameVersion, gameType, queueId, endedAt])

  /** @param {() => Promise<{ ok: boolean, error?: { message: string } }>} action */
  async function run(action) {
    setError(null)
    setBusy(true)
    const result = await action()
    setBusy(false)
    if (!result.ok) setError(result.error?.message ?? 'Something went wrong.')
  }

  let content
  if (!replay) {
    content = !error && <span className="text-fg-subtle">Checking replay…</span>
  } else if (block === 'disabled' || block === 'patching') {
    content = <span className="text-fg-subtle">{BLOCKED[block]}</span>
  } else if (replay.state === 'downloading') {
    const progress = replay.progress ?? 0
    content = (
      <span className="flex items-center gap-2 text-fg-muted">
        <span
          role="progressbar"
          aria-label="Downloading replay"
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-1.5 w-24 overflow-hidden rounded-full bg-raised"
        >
          <span className="block h-full rounded-full bg-accent" style={{ width: `${progress}%` }} />
        </span>
        Downloading {progress}%
      </span>
    )
  } else if (replay.state === 'watch' || replay.state === 'found') {
    content = (
      <IconButton
        label="Watch replay"
        title={block === 'in-game' ? BLOCKED['in-game'] : 'Watch replay in League'}
        disabled={busy || block === 'in-game'}
        onClick={() => run(() => window.api.watchReplay(gameId))}
      >
        <PlayIcon className="size-4" />
      </IconButton>
    )
  } else if (replay.state === 'download' || replay.state === 'retryDownload') {
    content = (
      <IconButton
        label={replay.state === 'retryDownload' ? 'Retry replay download' : 'Download replay'}
        disabled={busy}
        onClick={() => run(() => window.api.downloadReplay(gameId))}
      >
        <DownloadIcon className="size-4" />
      </IconButton>
    )
  } else if (replay.state === 'checking') {
    content = <span className="text-fg-subtle">Checking replay…</span>
  } else {
    content = (
      <span className="text-fg-subtle">{UNAVAILABLE[replay.state] ?? UNAVAILABLE.error}</span>
    )
  }

  return (
    <div className="flex items-center gap-1 text-xs">
      {error && (
        <span role="alert" className="text-danger">
          {error}
        </span>
      )}
      {content}
      <IconButton
        label="Open replay folder"
        onClick={() => run(() => window.api.openReplaysFolder())}
      >
        <FolderIcon className="size-4" />
      </IconButton>
    </div>
  )
}
