import { useEffect, useState } from 'react'
import ExternalLink from '@/components/ExternalLink.jsx'
import { SubSettingIcon } from '@/components/icons.jsx'
import { APP_NAME } from '@shared/app-info.js'
import { UI_SCALES } from '@shared/ui-scale.js'
import { useAppVersion, useSgpStatus, useUpdate } from '@/lib/hooks.js'

// Every control has the same height (fixed, not padding-based: inputs and selects size
// differently with padding) and fills the row's fixed-width control column.
/** How long after a change it is saved, and how long "Saved" stays on screen. */
const SAVE_DELAY_MS = 500
const SAVED_SHOWN_MS = 2000

const CONTROL =
  'h-9 w-full rounded-md border border-line-strong bg-raised px-3 text-sm text-fg placeholder:text-fg-faint focus:border-accent focus:ring-1 focus:ring-accent focus:outline-none'

/** The sections of the page, one at a time. */
const TABS = [
  { id: 'general', label: 'General' },
  { id: 'lobby', label: 'Lobby automation' },
  { id: 'champ-select', label: 'Champion select' },
  { id: 'mayhem', label: 'ARAM: Mayhem' },
  { id: 'ai', label: 'AI item advice' },
  { id: 'about', label: 'About' },
]
/** Where the open tab is kept: the page is rebuilt after a save and should come back to it. */
const TAB_KEY = 'settings-tab'

/**
 * @param {{
 *   settings: import('@/lib/hooks.js').Settings,
 *   onSave: (patch: object) => Promise<{ ok: boolean, issues?: string[] }>,
 *   savedAt: number,
 * }} props
 *   Changes are saved as they are made (`onSave`); `savedAt` is when the last save worked, kept by
 *   the app so it survives this page being rebuilt after a save.
 */
export default function SettingsPage({ settings, onSave, savedAt }) {
  const [tab, setTab] = useState(() => {
    const saved = sessionStorage.getItem(TAB_KEY)
    return TABS.some((item) => item.id === saved) ? /** @type {string} */ (saved) : 'general'
  })
  function selectTab(/** @type {string} */ id) {
    sessionStorage.setItem(TAB_KEY, id)
    setTab(id)
  }
  /** Arrow keys, Home and End move between the tabs, as in any tab bar. */
  function onTabKey(/** @type {import('react').KeyboardEvent} */ event) {
    const at = TABS.findIndex((item) => item.id === tab)
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: TABS.length - 1 }[event.key]
    if (to === undefined) return
    event.preventDefault()
    const next = TABS[(to + TABS.length) % TABS.length]
    selectTab(next.id)
    document.getElementById(`tab-${next.id}`)?.focus()
  }
  const [installDir, setInstallDir] = useState(settings.installDir ?? '')
  const [uiScale, setUiScale] = useState(settings.uiScale)
  const [autoSpells, setAutoSpells] = useState(settings.mayhemAutoSpells)
  const [autoItems, setAutoItems] = useState(settings.mayhemAutoItems)
  const [diversify, setDiversify] = useState(settings.itemSetDiversify)
  const [chatNote, setChatNote] = useState(settings.mayhemChatNote)
  const [autoOpen, setAutoOpen] = useState(settings.postGameAutoOpen)
  const [checkOnStart, setCheckOnStart] = useState(settings.checkUpdatesOnStart)
  const [debugMode, setDebugMode] = useState(settings.debugMode)
  const [together, setTogether] = useState(settings.togetherThreshold)
  const [csOpen, setCsOpen] = useState(settings.champSelectAutoOpen)
  const [autoAccept, setAutoAccept] = useState(settings.autoAcceptMatch)
  const [acceptDelay, setAcceptDelay] = useState(settings.autoAcceptDelay)
  const [autoHonor, setAutoHonor] = useState(settings.autoHonor)
  const [honorType, setHonorType] = useState(settings.autoHonorType)
  const [honorDelay, setHonorDelay] = useState(settings.autoHonorDelay)
  const [playAgain, setPlayAgain] = useState(settings.autoPlayAgain)
  const [playAgainDelay, setPlayAgainDelay] = useState(settings.autoPlayAgainDelay)
  const [autoStart, setAutoStart] = useState(settings.autoStartMatch)
  const [startDelay, setStartDelay] = useState(settings.autoStartDelay)
  const [autoRunes, setAutoRunes] = useState(settings.autoRunes)
  const [recognise, setRecognise] = useState(settings.augmentRecognition)
  const [itemAdvice, setItemAdvice] = useState(settings.itemAdvice)
  const [aiKey, setAiKey] = useState(settings.aiApiKey)
  const [aiModel, setAiModel] = useState(settings.aiModel)
  const [adviceKey, setAdviceKey] = useState(settings.adviceKey)
  const [adviceMode, setAdviceMode] = useState(settings.adviceMode)
  const [adviceAtStart, setAdviceAtStart] = useState(settings.adviceAtStart)
  const [flashKey, setFlashKey] = useState(settings.flashKey)
  const [source, setSource] = useState(settings.championInfoSource)
  const [buildSource, setBuildSource] = useState(settings.buildSource)
  const [opggCombos, setOpggCombos] = useState(settings.opggCombos)
  const version = useAppVersion()
  const { status: sgp, check } = useSgpStatus()
  const [saving, setSaving] = useState(false)
  const [problems, setProblems] = useState(/** @type {string[]} */ ([]))
  // "Saved" shows for a moment after each save: a render once the time is up takes it away.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!savedAt) return
    const timer = setTimeout(() => setNow(Date.now()), SAVED_SHOWN_MS + 50)
    return () => clearTimeout(timer)
  }, [savedAt])
  const justSaved = savedAt > 0 && Math.max(now, savedAt) - savedAt < SAVED_SHOWN_MS

  const dirty =
    installDir.trim() !== (settings.installDir ?? '') ||
    uiScale !== settings.uiScale ||
    autoSpells !== settings.mayhemAutoSpells ||
    autoItems !== settings.mayhemAutoItems ||
    diversify !== settings.itemSetDiversify ||
    chatNote !== settings.mayhemChatNote ||
    autoOpen !== settings.postGameAutoOpen ||
    checkOnStart !== settings.checkUpdatesOnStart ||
    debugMode !== settings.debugMode ||
    together !== settings.togetherThreshold ||
    csOpen !== settings.champSelectAutoOpen ||
    autoAccept !== settings.autoAcceptMatch ||
    acceptDelay !== settings.autoAcceptDelay ||
    autoHonor !== settings.autoHonor ||
    honorType !== settings.autoHonorType ||
    honorDelay !== settings.autoHonorDelay ||
    playAgain !== settings.autoPlayAgain ||
    playAgainDelay !== settings.autoPlayAgainDelay ||
    autoStart !== settings.autoStartMatch ||
    startDelay !== settings.autoStartDelay ||
    autoRunes !== settings.autoRunes ||
    recognise !== settings.augmentRecognition ||
    itemAdvice !== settings.itemAdvice ||
    aiKey.trim() !== settings.aiApiKey ||
    aiModel.trim() !== settings.aiModel ||
    adviceKey.trim() !== settings.adviceKey ||
    adviceMode !== settings.adviceMode ||
    adviceAtStart !== settings.adviceAtStart ||
    flashKey !== settings.flashKey ||
    source !== settings.championInfoSource ||
    buildSource !== settings.buildSource ||
    opggCombos !== settings.opggCombos

  async function save() {
    setSaving(true)
    setProblems([])
    const next = await onSave({
      installDir: installDir.trim() || null,
      uiScale,
      mayhemAutoSpells: autoSpells,
      mayhemAutoItems: autoItems,
      itemSetDiversify: diversify,
      mayhemChatNote: chatNote,
      postGameAutoOpen: autoOpen,
      checkUpdatesOnStart: checkOnStart,
      debugMode,
      togetherThreshold: together,
      champSelectAutoOpen: csOpen,
      autoAcceptMatch: autoAccept,
      autoAcceptDelay: acceptDelay,
      autoHonor,
      autoHonorType: honorType,
      autoHonorDelay: honorDelay,
      autoPlayAgain: playAgain,
      autoPlayAgainDelay: playAgainDelay,
      autoStartMatch: autoStart,
      autoStartDelay: startDelay,
      autoRunes,
      augmentRecognition: recognise,
      itemAdvice,
      aiApiKey: aiKey.trim(),
      aiModel: aiModel.trim(),
      adviceKey: adviceKey.trim(),
      adviceMode,
      adviceAtStart,
      flashKey,
      championInfoSource: source,
      buildSource,
      opggCombos,
    })
    setSaving(false)
    if (next.ok) setInstallDir((value) => value.trim())
    else setProblems(next.issues ?? ['Could not save settings.'])
  }

  // Every change is saved a moment after it is made (a typed number only once it is a valid one).
  // A save that did not work is not tried again until something else changes.
  const draftKey = JSON.stringify([
    installDir.trim(),
    uiScale,
    autoSpells,
    autoItems,
    diversify,
    chatNote,
    autoOpen,
    checkOnStart,
    debugMode,
    together,
    csOpen,
    autoAccept,
    acceptDelay,
    autoHonor,
    honorType,
    honorDelay,
    playAgain,
    playAgainDelay,
    autoStart,
    startDelay,
    autoRunes,
    recognise,
    itemAdvice,
    aiKey.trim(),
    aiModel.trim(),
    adviceKey.trim(),
    adviceMode,
    adviceAtStart,
    flashKey,
    source,
    buildSource,
    opggCombos,
  ])
  useEffect(() => {
    if (!dirty) return
    const timer = setTimeout(() => void save(), SAVE_DELAY_MS)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey])

  return (
    <section className="mx-auto w-full max-w-[82rem] space-y-6 p-8">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-2xl font-semibold">Settings</h1>
        <p role="status" className="text-sm text-ok">
          {saving ? <span className="text-fg-muted">Saving…</span> : justSaved ? 'Saved' : ''}
        </p>
      </div>
      <p className="-mt-3 text-sm text-fg-muted">
        The automations can also be switched on and off with the robot button in the title bar.
        Changes are saved as you make them.
      </p>
      {problems.length > 0 && (
        <ul role="alert" className="space-y-1 text-sm text-danger">
          {problems.map((issue) => (
            <li key={issue}>{issue}</li>
          ))}
        </ul>
      )}

      <div
        role="tablist"
        aria-label="Settings sections"
        onKeyDown={onTabKey}
        className="flex gap-1 overflow-x-auto border-b border-line"
      >
        {TABS.map((item) => (
          <button
            key={item.id}
            id={`tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            aria-controls="settings-panel"
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => selectTab(item.id)}
            className={`-mb-px shrink-0 border-b-2 px-4 py-2.5 text-sm font-medium focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none ${
              tab === item.id
                ? 'border-accent text-fg'
                : 'border-transparent text-fg-muted hover:text-fg'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="settings-panel" aria-labelledby={`tab-${tab}`} className="space-y-6">
        {tab === 'about' ? (
          <SettingsGroup>
            <SettingRow
              title="Remote data"
              description="Match history and player lookup come from Riot’s servers."
            >
              <RemoteDataStatus status={sgp} onCheck={check} />
            </SettingRow>
            <SettingRow title="Version" description={APP_NAME}>
              <p className="text-sm text-fg-muted tabular-nums sm:text-right">
                {version ? `v${version}` : '…'}
              </p>
            </SettingRow>
            <UpdatesRow />
          </SettingsGroup>
        ) : (
          <form onSubmit={(event) => event.preventDefault()} className="space-y-6">
            {tab === 'general' && (
              <>
                <SettingsGroup title="App">
                  <SettingRow
                    id="install-dir"
                    title="League install folder"
                    description="Where League of Legends is installed. Leave it empty to find it automatically; set it only if the app cannot find your client."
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
                    title="Region"
                    description="Detected from your League client. Used for match history and player lookup."
                  >
                    <p className="text-sm text-fg-muted sm:text-right">
                      {sgp.region ?? 'Log in to the League client'}
                    </p>
                  </SettingRow>
                  <SettingRow
                    id="check-updates-on-start"
                    title="Check for updates on startup"
                    description="Asks GitHub for the latest release a few seconds after the app starts. Only the app name is sent. You can also check from the About tab."
                  >
                    <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
                      <input
                        id="check-updates-on-start"
                        type="checkbox"
                        role="switch"
                        checked={checkOnStart}
                        onChange={(e) => setCheckOnStart(e.target.checked)}
                      />
                      {checkOnStart ? 'On' : 'Off'}
                    </label>
                  </SettingRow>
                  <SettingRow
                    id="debug-mode"
                    title="Debug mode"
                    description="Records what the app sends to and gets from the League client and the servers, and why each automation acts, on the Log page and in a file. The log has names and ids; passwords and tokens are hidden. It stays on this computer. Nothing is recorded while this is off."
                  >
                    <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
                      <input
                        id="debug-mode"
                        type="checkbox"
                        role="switch"
                        checked={debugMode}
                        onChange={(e) => setDebugMode(e.target.checked)}
                      />
                      {debugMode ? 'On' : 'Off'}
                    </label>
                  </SettingRow>
                </SettingsGroup>
                <SettingsGroup title="Match pages">
                  <SettingRow
                    id="together-threshold"
                    title="Often together"
                    description="How many of their last 20 games two players must have shared a team in before the Current match page marks them as playing together (2 to 10)."
                  >
                    <NumberInput
                      id="together-threshold"
                      value={together}
                      min={2}
                      max={10}
                      whole
                      unit="games"
                      onChange={setTogether}
                    />
                  </SettingRow>
                  <SettingRow
                    id="post-game-auto-open"
                    title="Open the post-game summary automatically"
                    description="When your game ends, shows the Post-game page. You can always open it from the sidebar."
                  >
                    <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
                      <input
                        id="post-game-auto-open"
                        type="checkbox"
                        role="switch"
                        checked={autoOpen}
                        onChange={(e) => setAutoOpen(e.target.checked)}
                      />
                      {autoOpen ? 'On' : 'Off'}
                    </label>
                  </SettingRow>
                  <SettingRow
                    id="champ-select-auto-open"
                    title="Open Current match automatically"
                    description="Shows the Current match page when champion select starts and when the match loads. If this is off, the page is still in the sidebar, with a dot during champion select."
                  >
                    <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
                      <input
                        id="champ-select-auto-open"
                        type="checkbox"
                        role="switch"
                        checked={csOpen}
                        onChange={(e) => setCsOpen(e.target.checked)}
                      />
                      {csOpen ? 'On' : 'Off'}
                    </label>
                  </SettingRow>
                </SettingsGroup>
              </>
            )}
            {tab === 'lobby' && (
              <>
                <SettingsGroup title="Before the game">
                  <SettingRow
                    id="auto-accept-match"
                    title="Accept the match"
                    description="Accepts the match for you when one is found. That is all it does: it never declines, queues or acts in the game."
                  >
                    <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
                      <input
                        id="auto-accept-match"
                        type="checkbox"
                        role="switch"
                        checked={autoAccept}
                        onChange={(e) => setAutoAccept(e.target.checked)}
                      />
                      {autoAccept ? 'On' : 'Off'}
                    </label>
                  </SettingRow>
                  <SettingRow
                    sub
                    disabled={!autoAccept}
                    id="auto-accept-delay"
                    title="Delay"
                    description="Seconds to wait after a match is found before accepting it (0 to 8). You can still accept it yourself in the meantime."
                  >
                    <NumberInput
                      id="auto-accept-delay"
                      value={acceptDelay}
                      max={8}
                      onChange={setAcceptDelay}
                    />
                  </SettingRow>
                </SettingsGroup>
                <SettingsGroup title="After the game">
                  <SettingRow
                    id="auto-honor"
                    title="Honor a teammate"
                    description="After the game, gives your honor vote to a random teammate (not a bot) on the honor screen."
                  >
                    <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
                      <input
                        id="auto-honor"
                        type="checkbox"
                        role="switch"
                        checked={autoHonor}
                        onChange={(e) => setAutoHonor(e.target.checked)}
                      />
                      {autoHonor ? 'On' : 'Off'}
                    </label>
                  </SettingRow>
                  <SettingRow
                    sub
                    disabled={!autoHonor}
                    id="auto-honor-type"
                    title="Honor to give"
                    description="Which honor the vote is for."
                  >
                    <select
                      id="auto-honor-type"
                      value={honorType}
                      onChange={(e) =>
                        setHonorType(
                          /** @type {'COOL' | 'SHOTCALLER' | 'HEART'} */ (e.target.value),
                        )
                      }
                      className={CONTROL}
                    >
                      <option value="HEART">Heart</option>
                      <option value="COOL">Cool</option>
                      <option value="SHOTCALLER">Shot caller</option>
                    </select>
                  </SettingRow>
                  <SettingRow
                    sub
                    disabled={!autoHonor}
                    id="auto-honor-delay"
                    title="Delay"
                    description="Seconds to wait after the honor vote appears before giving the honors (0 to 35)."
                  >
                    <NumberInput
                      id="auto-honor-delay"
                      value={honorDelay}
                      max={35}
                      onChange={setHonorDelay}
                    />
                  </SettingRow>
                  <SettingRow
                    id="auto-play-again"
                    title="Back to the lobby"
                    description="After the game, goes back to the lobby, like the Play again button. It does not start a new queue."
                  >
                    <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
                      <input
                        id="auto-play-again"
                        type="checkbox"
                        role="switch"
                        checked={playAgain}
                        onChange={(e) => setPlayAgain(e.target.checked)}
                      />
                      {playAgain ? 'On' : 'Off'}
                    </label>
                  </SettingRow>
                  <SettingRow
                    sub
                    disabled={!playAgain}
                    id="auto-play-again-delay"
                    title="Delay"
                    description="Seconds to wait after the game before going back (0 to 30). It goes back after the honors."
                  >
                    <NumberInput
                      id="auto-play-again-delay"
                      value={playAgainDelay}
                      max={30}
                      onChange={setPlayAgainDelay}
                    />
                  </SettingRow>
                  <SettingRow
                    id="auto-start-match"
                    title="Start the next match"
                    description="After a game, once you are back in the lobby, starts the queue for you if you are the leader. It never starts a queue in a lobby you opened yourself."
                  >
                    <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
                      <input
                        id="auto-start-match"
                        type="checkbox"
                        role="switch"
                        checked={autoStart}
                        onChange={(e) => setAutoStart(e.target.checked)}
                      />
                      {autoStart ? 'On' : 'Off'}
                    </label>
                  </SettingRow>
                  <SettingRow
                    sub
                    disabled={!autoStart}
                    id="auto-start-delay"
                    title="Delay"
                    description="Seconds to wait in the lobby before starting the queue (0 to 30)."
                  >
                    <NumberInput
                      id="auto-start-delay"
                      value={startDelay}
                      max={30}
                      onChange={setStartDelay}
                    />
                  </SettingRow>
                </SettingsGroup>
              </>
            )}
            {tab === 'champ-select' && (
              <>
                <SettingsGroup title="Summoner spells and runes">
                  <SettingRow
                    id="mayhem-auto-spells"
                    title="Set summoner spells"
                    description="In champion select, picks your champion’s most played summoner spells (Summoner’s Rift, ARAM, URF and ARAM: Mayhem; Arena has none) and updates them if you swap champion or role. You can also set them yourself with the Use buttons on Champion info."
                  >
                    <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
                      <input
                        id="mayhem-auto-spells"
                        type="checkbox"
                        role="switch"
                        checked={autoSpells}
                        onChange={(e) => setAutoSpells(e.target.checked)}
                      />
                      {autoSpells ? 'On' : 'Off'}
                    </label>
                  </SettingRow>
                  <SettingRow
                    sub
                    disabled={!autoSpells}
                    id="flash-key"
                    title="Flash key"
                    description="Which key Flash goes on whenever the app sets your spells: the first slot (D), the second (F), or wherever it is now."
                  >
                    <select
                      id="flash-key"
                      value={flashKey}
                      onChange={(e) =>
                        setFlashKey(/** @type {'keep' | 'D' | 'F'} */ (e.target.value))
                      }
                      className={CONTROL}
                    >
                      <option value="keep">Keep my current key</option>
                      <option value="D">D (first slot)</option>
                      <option value="F">F (second slot)</option>
                    </select>
                  </SettingRow>
                  <SettingRow
                    id="auto-runes"
                    title="Set the runes"
                    description="In champion select, sets your champion’s most played rune page (Summoner’s Rift, ARAM and URF) and makes it your current page; ARAM: Mayhem and Arena have no runes. It uses a page named after the app. If every page slot is taken, the first time it replaces your last page and keeps using that one."
                  >
                    <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
                      <input
                        id="auto-runes"
                        type="checkbox"
                        role="switch"
                        checked={autoRunes}
                        onChange={(e) => setAutoRunes(e.target.checked)}
                      />
                      {autoRunes ? 'On' : 'Off'}
                    </label>
                  </SettingRow>
                </SettingsGroup>
                <SettingsGroup title="Item set">
                  <SettingRow
                    id="mayhem-auto-items"
                    title="Import the item set"
                    description="In champion select (Arena included), adds your champion’s most played build to the League client as an item set and updates it if you swap champion or role. It only replaces the set the app made before; your own sets are never touched."
                  >
                    <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
                      <input
                        id="mayhem-auto-items"
                        type="checkbox"
                        role="switch"
                        checked={autoItems}
                        onChange={(e) => setAutoItems(e.target.checked)}
                      />
                      {autoItems ? 'On' : 'Off'}
                    </label>
                  </SettingRow>
                  <SettingRow
                    sub
                    disabled={!autoItems}
                    id="item-set-diversify"
                    title="Varied item set blocks"
                    description="Fills each block with different items instead of repeating the same ones in another order (for example 1-2-3 then 1-2-4, not 3-2-1)."
                  >
                    <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
                      <input
                        id="item-set-diversify"
                        type="checkbox"
                        role="switch"
                        checked={diversify}
                        onChange={(e) => setDiversify(e.target.checked)}
                      />
                      {diversify ? 'On' : 'Off'}
                    </label>
                  </SettingRow>
                  <SettingRow
                    id="mayhem-chat-note"
                    title="Chat note"
                    description="Adds one line to the champion select chat listing what was set up, for example “[League Tool] Ashe - Summoner Spells ✔, Runes ✔, Item Set ✔”."
                  >
                    <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
                      <input
                        id="mayhem-chat-note"
                        type="checkbox"
                        role="switch"
                        checked={chatNote}
                        onChange={(e) => setChatNote(e.target.checked)}
                      />
                      {chatNote ? 'On' : 'Off'}
                    </label>
                  </SettingRow>
                </SettingsGroup>
              </>
            )}
            {tab === 'mayhem' && (
              <>
                <SettingsGroup title="Data sources">
                  <SettingRow
                    id="mayhem-source"
                    title="ARAM: Mayhem augments"
                    description="Where ARAM: Mayhem’s augments, tiers and combos come from. It is used on the Champion info page and in the augment overlay."
                  >
                    <select
                      id="mayhem-source"
                      value={source}
                      onChange={(e) =>
                        setSource(/** @type {'opgg' | 'arammayhem'} */ (e.target.value))
                      }
                      className={CONTROL}
                    >
                      <option value="opgg">OP.GG</option>
                      <option value="arammayhem">arammayhem.com</option>
                    </select>
                  </SettingRow>
                  <SettingRow
                    sub
                    disabled={source !== 'opgg'}
                    id="opgg-combos"
                    title="Add arammayhem.com combos"
                    description="With OP.GG data (always on with arammayhem.com, which has them), also show arammayhem.com’s augment combos and their comments on Champion info and in the overlay. OP.GG has no combos of its own."
                  >
                    <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
                      <input
                        id="opgg-combos"
                        type="checkbox"
                        role="switch"
                        checked={source !== 'opgg' || opggCombos}
                        onChange={(e) => setOpggCombos(e.target.checked)}
                      />
                      {source !== 'opgg' || opggCombos ? 'On' : 'Off'}
                    </label>
                  </SettingRow>
                  <SettingRow
                    id="mayhem-build-source"
                    title="ARAM: Mayhem build"
                    description="Where ARAM: Mayhem’s items and skill order come from: on the Champion info page, for the item set import and for the AI item advice. OP.GG has no Mayhem build, so it shows normal ARAM’s. Summoner spells always come from OP.GG."
                  >
                    <select
                      id="mayhem-build-source"
                      value={buildSource}
                      onChange={(e) =>
                        setBuildSource(/** @type {'opgg' | 'arammayhem'} */ (e.target.value))
                      }
                      className={CONTROL}
                    >
                      <option value="opgg">OP.GG</option>
                      <option value="arammayhem">arammayhem.com</option>
                    </select>
                  </SettingRow>
                </SettingsGroup>
                <SettingsGroup title="In game">
                  <SettingRow
                    id="augment-recognition"
                    title="Augment overlay"
                    description="In ARAM: Mayhem and Arena, reads your augment choices from the screen and shows each augment’s tier (Mayhem) and pick rate over the cards, with the combos it is part of (Mayhem). Only the card area is read, and nothing is saved or sent. The first time, it downloads about 20 MB of text-recognition data. Needs the game in borderless or windowed mode on your main screen."
                  >
                    <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
                      <input
                        id="augment-recognition"
                        type="checkbox"
                        role="switch"
                        checked={recognise}
                        onChange={(e) => setRecognise(e.target.checked)}
                      />
                      {recognise ? 'On' : 'Off'}
                    </label>
                  </SettingRow>
                </SettingsGroup>
              </>
            )}
            {tab === 'ai' && (
              <>
                <SettingsGroup title="Item advice (experimental)">
                  <SettingRow
                    id="item-advice"
                    title="Item advice"
                    description="In a game, asks Google’s Gemini model which items to consider, from your gold, your items and stats, and the items everyone owns (what the Tab scoreboard shows), and lists them at the right of the screen while you hold Tab (or the key you choose). Only champion and item names and numbers are sent, never screenshots or account names. It asks when items change (never twice for the same picture, at least 30 seconds apart, at most 40 times a game), using your own API key."
                  >
                    <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
                      <input
                        id="item-advice"
                        type="checkbox"
                        role="switch"
                        checked={itemAdvice}
                        onChange={(e) => setItemAdvice(e.target.checked)}
                      />
                      {itemAdvice ? 'On' : 'Off'}
                    </label>
                  </SettingRow>
                  <SettingRow
                    id="ai-key"
                    title="Gemini API key"
                    description={
                      <>
                        Free keys at{' '}
                        <ExternalLink href="https://aistudio.google.com/api-keys">
                          Google AI Studio
                        </ExternalLink>
                        . Kept in the settings file on this computer.
                      </>
                    }
                    sub
                  >
                    <input
                      id="ai-key"
                      type="password"
                      value={aiKey}
                      onChange={(e) => setAiKey(e.target.value)}
                      placeholder="Paste your key"
                      autoComplete="off"
                      spellCheck={false}
                      className={CONTROL}
                    />
                  </SettingRow>
                  <SettingRow
                    id="ai-model"
                    title="Model"
                    description={
                      <>
                        The Gemini model to ask. A small, fast one is enough.{' '}
                        <ExternalLink href="https://aistudio.google.com/docs/choosing-a-model">
                          Choosing a model
                        </ExternalLink>
                      </>
                    }
                    sub
                  >
                    <input
                      id="ai-model"
                      type="text"
                      value={aiModel}
                      onChange={(e) => setAiModel(e.target.value)}
                      spellCheck={false}
                      className={CONTROL}
                    />
                  </SettingRow>
                  <SettingRow
                    id="advice-mode"
                    title="Show when"
                    description="Hold the key to see the advice, or press it once to show it and again to hide it."
                    sub
                  >
                    <select
                      id="advice-mode"
                      value={adviceMode}
                      onChange={(e) =>
                        setAdviceMode(/** @type {'hold' | 'press'} */ (e.target.value))
                      }
                      className={CONTROL}
                    >
                      <option value="hold">I hold the key</option>
                      <option value="press">I press the key</option>
                    </select>
                  </SettingRow>
                  <SettingRow
                    id="advice-at-start"
                    title="Show at game start"
                    description="Shows the advice on its own when a game starts, until you press the show key once."
                    sub
                  >
                    <label className="flex items-center gap-3 text-sm text-fg-muted sm:justify-end">
                      <input
                        id="advice-at-start"
                        type="checkbox"
                        role="switch"
                        checked={adviceAtStart}
                        onChange={(e) => setAdviceAtStart(e.target.checked)}
                      />
                      {adviceAtStart ? 'On' : 'Off'}
                    </label>
                  </SettingRow>
                  <SettingRow
                    title="Connection"
                    description="Checks that the saved key and model work. Nothing about a game is sent."
                    sub
                  >
                    <TestAi disabled={dirty} />
                  </SettingRow>
                  <SettingRow
                    id="advice-key"
                    title="Show key"
                    description="The key that shows the advice. Tab is the scoreboard’s key, so it appears with it. Use a key name (Tab, Alt, Z, F3) or a combination like Alt+I."
                    sub
                  >
                    <input
                      id="advice-key"
                      type="text"
                      value={adviceKey}
                      onChange={(e) => setAdviceKey(e.target.value)}
                      spellCheck={false}
                      className={CONTROL}
                    />
                  </SettingRow>
                </SettingsGroup>
              </>
            )}
          </form>
        )}
      </div>
    </section>
  )
}

const UPDATE_BUTTON =
  'inline-flex h-8 items-center rounded-md bg-accent px-3 text-xs font-medium text-on-accent hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none'

/**
 * The update check: its answer under the description on the left (where there is room), and on
 * the right the Install (or Download, for the portable version) button when a newer version
 * exists, next to Check for updates.
 */
function UpdatesRow() {
  const { state, check, download, install } = useUpdate()
  const checking = state.status === 'checking'
  const checkedAt = state.checkedAt ? new Date(state.checkedAt).toLocaleTimeString() : null
  let text = 'Not checked yet.'
  let tone = 'text-fg-muted'
  if (checking) text = 'Checking…'
  else if (state.status === 'failed') {
    text = state.error ?? 'The update check failed.'
    tone = 'text-danger'
  } else if (state.status === 'ready' && state.none) {
    text = 'No release found. If the repository is private, the check cannot see it.'
  } else if (state.status === 'ready' && state.available && state.latest) {
    text = `Version ${state.latest.version} is available.`
    tone = 'text-ok'
    if (state.install.status === 'downloading') text += ` Downloading… ${state.install.percent}%`
    else if (state.install.status === 'ready') text += ' Downloaded: restart to install it.'
    else if (state.install.status === 'failed') {
      text = state.install.error ?? 'The update could not be downloaded.'
      tone = 'text-danger'
    }
  } else if (state.status === 'ready') {
    text = 'Up to date.'
  }
  // When the answer was read (not for a check that is running or failed).
  const lastChecked = state.status === 'ready' && checkedAt ? `Last checked ${checkedAt}` : null
  return (
    <SettingRow
      title="Updates"
      description="Looks for a newer version on GitHub. Nothing is downloaded until you click, and it installs when you restart. The portable version links to the download instead."
      note={
        <p role="status" className="mt-2 text-xs">
          <span className={tone}>{text}</span>
          {lastChecked && (
            <span className="ml-3 text-xs text-fg-subtle tabular-nums">{lastChecked}</span>
          )}
        </p>
      }
    >
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        {state.available && state.canInstall && state.install.status === 'ready' && (
          <button type="button" onClick={install} className={UPDATE_BUTTON}>
            Restart to update
          </button>
        )}
        {state.available && state.canInstall && state.install.status !== 'ready' && (
          <button
            type="button"
            onClick={download}
            disabled={state.install.status === 'downloading'}
            className={`${UPDATE_BUTTON} disabled:cursor-not-allowed disabled:opacity-40`}
          >
            Install {state.latest?.version}
          </button>
        )}
        {state.available && state.latest && !state.canInstall && (
          <a
            href={state.latest.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 items-center rounded-md bg-accent px-3 text-xs font-medium text-on-accent hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
          >
            Download {state.latest.version}
          </a>
        )}
        <button
          type="button"
          onClick={check}
          disabled={checking}
          className="h-8 shrink-0 rounded-md border border-line-strong px-3 text-xs font-medium text-fg-soft hover:bg-raised hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
        >
          Check for updates
        </button>
      </div>
    </SettingRow>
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

/**
 * The AI connection test: asks the model something tiny with the saved key and says how it went.
 * Disabled while a change is not saved yet (the test uses what is saved).
 *
 * @param {{ disabled: boolean }} props
 */
function TestAi({ disabled }) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(
    /** @type {{ ok: boolean, message: string } | null} */ (null),
  )
  async function run() {
    setBusy(true)
    setResult(null)
    try {
      setResult(await window.api.testAi())
    } catch {
      setResult({ ok: false, message: 'The test could not run.' })
    }
    setBusy(false)
  }
  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={run}
        disabled={disabled || busy}
        className="h-8 rounded-md border border-line-strong px-3 text-xs font-medium text-fg-soft hover:bg-raised hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
      >
        {busy ? 'Testing…' : 'Test connection'}
      </button>
      {result && (
        <p role="status" className={`text-xs ${result.ok ? 'text-ok' : 'text-danger'}`}>
          {result.message}
        </p>
      )}
    </div>
  )
}

/**
 * A number typed in: seconds with decimals (rounded to 0.01), or with `whole` a whole number. A
 * number above the maximum becomes the maximum; an empty or half-typed box goes back to the last
 * valid number when it loses focus.
 *
 * @param {{
 *   id: string, value: number, max: number, onChange: (value: number) => void,
 *   min?: number, whole?: boolean, unit?: string,
 * }} props
 */
function NumberInput({ id, value, max, onChange, min = 0, whole = false, unit = 'seconds' }) {
  // What is being typed; null when not editing, so the box shows the saved number.
  const [text, setText] = useState(/** @type {string | null} */ (null))
  return (
    <div className="flex items-center gap-2 sm:justify-end">
      <input
        id={id}
        type="number"
        inputMode={whole ? 'numeric' : 'decimal'}
        min={min}
        max={max}
        step={whole ? 1 : 0.1}
        value={text ?? String(value)}
        onChange={(e) => {
          setText(e.target.value)
          const n = Number(e.target.value)
          if (e.target.value !== '' && Number.isFinite(n) && n >= min) {
            onChange(Math.min(whole ? Math.round(n) : Math.round(n * 100) / 100, max))
          }
        }}
        onBlur={() => setText(null)}
        className={`${CONTROL} w-24`}
      />
      <span className="w-16 text-sm text-fg-muted">{unit}</span>
    </div>
  )
}

/** A titled card of setting rows separated by dividers. */
function SettingsGroup({ title, children }) {
  return (
    <fieldset className="space-y-2">
      {title && (
        <legend className="mb-2 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
          {title}
        </legend>
      )}
      <div className="divide-y divide-line rounded-lg border border-line bg-surface">
        {children}
      </div>
    </fieldset>
  )
}

/**
 * One setting: title and description on the left, its control on the right. Without an `id`
 * the row is read-only (no control to label), e.g. the version. A `sub` row belongs to the one
 * above it: indented, with an arrow pointing at it; `disabled` (its parent is off) greys it out and
 * locks the control. `note` is a line under the description (the update check's answer).
 */
function SettingRow({ id, title, description, note, children, sub = false, disabled = false }) {
  const Title = id ? 'label' : 'div'
  return (
    <div
      className={`flex flex-col gap-3 py-4 pr-5 sm:flex-row sm:items-center sm:justify-between sm:gap-8 ${
        sub ? 'bg-raised/20 pl-5 sm:pl-12' : 'pl-5'
      } ${disabled ? 'opacity-50' : ''}`}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        {sub && <SubSettingIcon className="mt-0.5 size-4 shrink-0 text-fg-subtle" />}
        <div className="min-w-0">
          <Title htmlFor={id} className="block text-sm font-medium text-fg">
            {title}
          </Title>
          <p className="mt-0.5 text-xs text-fg-subtle">{description}</p>
          {note}
        </div>
      </div>
      <fieldset disabled={disabled} className="m-0 w-full min-w-0 shrink-0 border-0 p-0 sm:w-72">
        {children}
      </fieldset>
    </div>
  )
}
