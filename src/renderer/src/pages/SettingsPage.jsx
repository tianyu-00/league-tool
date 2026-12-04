import { useState } from 'react'
import { SubSettingIcon } from '@/components/icons.jsx'
import { APP_NAME } from '@shared/app-info.js'
import { UI_SCALES } from '@shared/ui-scale.js'
import { useAppVersion, useSgpStatus } from '@/lib/hooks.js'

// Every control has the same height (fixed, not padding-based: inputs and selects size
// differently with padding) and fills the row's fixed-width control column.
const CONTROL =
  'h-9 w-full rounded-md border border-line-strong bg-raised px-3 text-sm text-fg placeholder:text-fg-faint focus:border-accent focus:ring-1 focus:ring-accent focus:outline-none'

/**
 * @param {{
 *   settings: import('@/lib/hooks.js').Settings,
 *   onSave: (patch: object) => Promise<{ ok: boolean, issues?: string[] }>,
 * }} props
 */
export default function SettingsPage({ settings, onSave }) {
  const [installDir, setInstallDir] = useState(settings.installDir ?? '')
  const [uiScale, setUiScale] = useState(settings.uiScale)
  const [autoSpells, setAutoSpells] = useState(settings.mayhemAutoSpells)
  const [autoItems, setAutoItems] = useState(settings.mayhemAutoItems)
  const [diversify, setDiversify] = useState(settings.itemSetDiversify)
  const [chatNote, setChatNote] = useState(settings.mayhemChatNote)
  const [autoOpen, setAutoOpen] = useState(settings.postGameAutoOpen)
  const [csOpen, setCsOpen] = useState(settings.champSelectAutoOpen)
  const [autoAccept, setAutoAccept] = useState(settings.autoAcceptMatch)
  const [autoRunes, setAutoRunes] = useState(settings.autoRunes)
  const [recognise, setRecognise] = useState(settings.augmentRecognition)
  const [flashKey, setFlashKey] = useState(settings.flashKey)
  const version = useAppVersion()
  const { status: sgp, check } = useSgpStatus()
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState(
    /** @type {{ ok: boolean, issues?: string[] } | null} */ (null),
  )

  const dirty =
    installDir.trim() !== (settings.installDir ?? '') ||
    uiScale !== settings.uiScale ||
    autoSpells !== settings.mayhemAutoSpells ||
    autoItems !== settings.mayhemAutoItems ||
    diversify !== settings.itemSetDiversify ||
    chatNote !== settings.mayhemChatNote ||
    autoOpen !== settings.postGameAutoOpen ||
    csOpen !== settings.champSelectAutoOpen ||
    autoAccept !== settings.autoAcceptMatch ||
    autoRunes !== settings.autoRunes ||
    recognise !== settings.augmentRecognition ||
    flashKey !== settings.flashKey

  async function handleSubmit(event) {
    event.preventDefault()
    setSaving(true)
    setResult(null)
    const next = await onSave({
      installDir: installDir.trim() || null,
      uiScale,
      mayhemAutoSpells: autoSpells,
      mayhemAutoItems: autoItems,
      itemSetDiversify: diversify,
      mayhemChatNote: chatNote,
      postGameAutoOpen: autoOpen,
      champSelectAutoOpen: csOpen,
      autoAcceptMatch: autoAccept,
      autoRunes,
      augmentRecognition: recognise,
      flashKey,
    })
    setSaving(false)
    setResult(next)
    if (next.ok) setInstallDir((value) => value.trim())
  }

  return (
    <section className="mx-auto w-full max-w-[82rem] space-y-6 p-8">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <p className="-mt-3 text-sm text-fg-muted">
        The automations can also be switched on and off with the robot button in the title bar.
      </p>

      <form onSubmit={handleSubmit} className="space-y-4">
        <SettingsGroup title="General">
          <SettingRow
            id="install-dir"
            title="League install folder"
            description="Leave empty to detect it automatically. Only needed if League is not in the default folder."
          >
            <input
              id="install-dir"
              type="text"
              value={installDir}
              onChange={(e) => setInstallDir(e.target.value)}
              placeholder="Auto-detect"
              spellCheck={false}
              className={CONTROL}
            />
          </SettingRow>

          <SettingRow
            id="ui-scale"
            title="Interface size"
            description="Makes text, icons and spacing larger or smaller."
          >
            <select
              id="ui-scale"
              value={uiScale}
              onChange={(e) => setUiScale(Number(e.target.value))}
              className={CONTROL}
            >
              {UI_SCALES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </SettingRow>

          <SettingRow
            id="post-game-auto-open"
            title="Open the post-game summary by itself"
            description="When a game ends, switch to the Post-game page and bring the app window in front of the League client. When off, the summary is still there, in the sidebar, whenever you want it."
          >
            <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
              <input
                id="post-game-auto-open"
                type="checkbox"
                checked={autoOpen}
                onChange={(e) => setAutoOpen(e.target.checked)}
                className="size-4 accent-accent"
              />
              {autoOpen ? 'On' : 'Off'}
            </label>
          </SettingRow>

          <SettingRow
            id="champ-select-auto-open"
            title="Open the current match page by itself"
            description="When a champion select starts, switch to the Current match page. When the match starts (the game loads), bring the app window in front of the League client and the game. When off, the page is still in the sidebar (with a dot while a champion select is running)."
          >
            <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
              <input
                id="champ-select-auto-open"
                type="checkbox"
                checked={csOpen}
                onChange={(e) => setCsOpen(e.target.checked)}
                className="size-4 accent-accent"
              />
              {csOpen ? 'On' : 'Off'}
            </label>
          </SettingRow>

          <SettingRow
            title="Region"
            description="Taken from the League client. Used for match history and player lookup."
          >
            <p className="text-sm text-fg-muted sm:text-right">
              {sgp.region ?? 'Log in to the League client'}
            </p>
          </SettingRow>
        </SettingsGroup>

        <SettingsGroup title="Automation">
          <SettingRow
            id="auto-accept-match"
            title="Accept the match automatically"
            description="When a match is found, click Accept for you. It only does what you would do on the Match found window, once per match; it never declines, queues or does anything in the game. Off by default."
          >
            <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
              <input
                id="auto-accept-match"
                type="checkbox"
                checked={autoAccept}
                onChange={(e) => setAutoAccept(e.target.checked)}
                className="size-4 accent-accent"
              />
              {autoAccept ? 'On' : 'Off'}
            </label>
          </SettingRow>

          <SettingRow
            id="mayhem-auto-spells"
            title="Set summoner spells automatically"
            description="In a champion select (Summoner's Rift, ARAM, URF or ARAM: Mayhem), set the most played spells for your champion (and role), and again if you swap. Without it, the Use buttons on the Champion info page set them when you click."
          >
            <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
              <input
                id="mayhem-auto-spells"
                type="checkbox"
                checked={autoSpells}
                onChange={(e) => setAutoSpells(e.target.checked)}
                className="size-4 accent-accent"
              />
              {autoSpells ? 'On' : 'Off'}
            </label>
          </SettingRow>

          <SettingRow
            sub
            id="flash-key"
            title="Flash key"
            description="Which key Flash goes on when the app sets your spells, from the Use buttons or automatically. D is the first spell slot and F the second; if you rebind those keys in League, the slots stay the same."
          >
            <select
              id="flash-key"
              value={flashKey}
              onChange={(e) => setFlashKey(/** @type {'keep' | 'D' | 'F'} */ (e.target.value))}
              className={CONTROL}
            >
              <option value="keep">Keep my current key</option>
              <option value="D">D (first slot)</option>
              <option value="F">F (second slot)</option>
            </select>
          </SettingRow>

          <SettingRow
            id="mayhem-auto-items"
            title="Import the build as an item set automatically"
            description="In a champion select (Summoner's Rift, ARAM, URF or ARAM: Mayhem), add your champion's most played items to the League client as an item set, and again if you swap. It replaces only the set this app made; your own sets stay."
          >
            <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
              <input
                id="mayhem-auto-items"
                type="checkbox"
                checked={autoItems}
                onChange={(e) => setAutoItems(e.target.checked)}
                className="size-4 accent-accent"
              />
              {autoItems ? 'On' : 'Off'}
            </label>
          </SettingRow>

          <SettingRow
            sub
            id="item-set-diversify"
            title="Varied item set blocks"
            description="Starting and core items are listed as their top 3 options. When on, an option with the same items as one above it in another order (1-2-3 and 3-2-1) is skipped, so each block buys something different."
          >
            <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
              <input
                id="item-set-diversify"
                type="checkbox"
                checked={diversify}
                onChange={(e) => setDiversify(e.target.checked)}
                className="size-4 accent-accent"
              />
              {diversify ? 'On' : 'Off'}
            </label>
          </SettingRow>

          <SettingRow
            id="auto-runes"
            title="Set the runes automatically"
            description="In a champion select (Summoner's Rift, ARAM or URF; ARAM: Mayhem has no runes), put your champion's most played rune page in the League client and make it the current one, and again if you swap. It writes a page named after the app. The first time, if you have no free rune page, it takes your last one; after that it keeps using that page."
          >
            <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
              <input
                id="auto-runes"
                type="checkbox"
                checked={autoRunes}
                onChange={(e) => setAutoRunes(e.target.checked)}
                className="size-4 accent-accent"
              />
              {autoRunes ? 'On' : 'Off'}
            </label>
          </SettingRow>

          <SettingRow
            id="mayhem-chat-note"
            title="Chat note after the champion select imports"
            description="When the spells, item set and runes are set for your champion in a champion select, put one short 'celebration' line in the champion select chat that says what was set up (for example “[League Tool] Ashe - Summoner Spells ✔, Runes ✔, Item Set ✔”). Off by default. Check in a lobby with a friend whether anyone but you can see it before relying on it."
          >
            <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
              <input
                id="mayhem-chat-note"
                type="checkbox"
                checked={chatNote}
                onChange={(e) => setChatNote(e.target.checked)}
                className="size-4 accent-accent"
              />
              {chatNote ? 'On' : 'Off'}
            </label>
          </SettingRow>

          <SettingRow
            id="augment-recognition"
            title="Augment overlay"
            description="In an ARAM: Mayhem game, keep looking at your main screen to read which augments you are offered, and show each one's tier and pick rate for your champion over the cards, with the combos they are part of. Click-through; it only reads the area of the cards and nothing is stored or sent anywhere; the game is not touched. The first time it downloads the text recogniser's language data (about 20 MB). The game must be visible on your main screen (borderless or windowed)."
          >
            <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
              <input
                id="augment-recognition"
                type="checkbox"
                checked={recognise}
                onChange={(e) => setRecognise(e.target.checked)}
                className="size-4 accent-accent"
              />
              {recognise ? 'On' : 'Off'}
            </label>
          </SettingRow>
        </SettingsGroup>

        {result && !result.ok && (
          <ul role="alert" className="space-y-1 text-sm text-danger">
            {result.issues?.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        )}

        <div className="flex items-center justify-end gap-4">
          {result?.ok && !dirty && <span className="text-sm text-ok">Saved</span>}
          <button
            type="submit"
            disabled={!dirty || saving}
            className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>

      <SettingsGroup title="About">
        <SettingRow
          title="Remote data"
          description="Match history and player lookup come from Riot's servers."
        >
          <RemoteDataStatus status={sgp} onCheck={check} />
        </SettingRow>
        <SettingRow title="Version" description={APP_NAME}>
          <p className="text-sm text-fg-muted tabular-nums sm:text-right">
            {version ? `v${version}` : '…'}
          </p>
        </SettingRow>
      </SettingsGroup>
    </section>
  )
}

const SGP_STATE = {
  unavailable: { text: 'Log in to the League client', dot: 'bg-fg-faint' },
  checking: { text: 'Checking…', dot: 'bg-warn animate-pulse' },
  ok: { text: 'Working', dot: 'bg-ok' },
  error: { text: 'Not working', dot: 'bg-danger' },
}

/**
 * @param {{ status: import('@/lib/hooks.js').SgpStatus, onCheck: () => void }} props
 */
function RemoteDataStatus({ status, onCheck }) {
  const { text, dot } = SGP_STATE[status.state] ?? SGP_STATE.unavailable
  const canCheck = status.state === 'ok' || status.state === 'error'
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <span role="status" className="flex items-center gap-2 text-sm text-fg-muted">
          <span className={`size-2 shrink-0 rounded-full ${dot}`} />
          {text}
        </span>
        <button
          type="button"
          onClick={onCheck}
          disabled={!canCheck}
          className="h-8 shrink-0 rounded-md border border-line-strong px-3 text-xs font-medium text-fg-soft hover:bg-raised hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
        >
          Check again
        </button>
      </div>
      {status.state === 'error' && status.error && (
        <p className="text-xs text-danger">{status.error}</p>
      )}
    </div>
  )
}

/** A titled card of setting rows separated by dividers. */
function SettingsGroup({ title, children }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-semibold text-fg-soft">{title}</legend>
      <div className="divide-y divide-line rounded-lg border border-line bg-surface">
        {children}
      </div>
    </fieldset>
  )
}

/**
 * One setting: title and description on the left, its control on the right. Without an `id`
 * the row is read-only (no control to label), e.g. the version. A `sub` row belongs to the one
 * above it: indented, with an arrow pointing at it.
 */
function SettingRow({ id, title, description, children, sub = false }) {
  const Title = id ? 'label' : 'div'
  return (
    <div
      className={`flex flex-col gap-3 py-4 pr-5 sm:flex-row sm:items-center sm:justify-between sm:gap-8 ${
        sub ? 'bg-raised/20 pl-5 sm:pl-12' : 'pl-5'
      }`}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        {sub && <SubSettingIcon className="mt-0.5 size-4 shrink-0 text-fg-subtle" />}
        <div className="min-w-0">
          <Title htmlFor={id} className="block text-sm font-medium text-fg">
            {title}
          </Title>
          <p className="mt-0.5 text-xs text-fg-subtle">{description}</p>
        </div>
      </div>
      <div className="w-full shrink-0 sm:w-72">{children}</div>
    </div>
  )
}
