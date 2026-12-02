import { useEffect, useState } from 'react'
import { FolderIcon } from './icons.jsx'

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

const buttonClass =
  'h-7 rounded-md border border-line-strong px-3 text-xs font-medium text-fg-soft hover:bg-raised hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent'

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
      <button
        type="button"
        disabled={busy || block === 'in-game'}
        title={block === 'in-game' ? BLOCKED['in-game'] : 'Opens the replay in League'}
        onClick={() => run(() => window.api.watchReplay(gameId))}
        className={buttonClass}
      >
        Watch replay
      </button>
    )
  } else if (replay.state === 'download' || replay.state === 'retryDownload') {
    content = (
      <button
        type="button"
        disabled={busy}
        onClick={() => run(() => window.api.downloadReplay(gameId))}
        className={buttonClass}
      >
        {replay.state === 'retryDownload' ? 'Retry download' : 'Download replay'}
      </button>
    )
  } else if (replay.state === 'checking') {
    content = <span className="text-fg-subtle">Checking replay…</span>
  } else {
    content = (
      <span className="text-fg-subtle">{UNAVAILABLE[replay.state] ?? UNAVAILABLE.error}</span>
    )
  }

  return (
    <div className="flex items-center gap-2 text-xs">
      {error && (
        <span role="alert" className="text-danger">
          {error}
        </span>
      )}
      {content}
      <button
        type="button"
        onClick={() => run(() => window.api.openReplaysFolder())}
        aria-label="Open replay folder"
        title="Open replay folder"
        className="flex size-7 items-center justify-center rounded-md text-fg-muted hover:bg-raised hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
      >
        <FolderIcon className="size-4" />
      </button>
    </div>
  )
}
