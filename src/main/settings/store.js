import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { z } from 'zod'
import { REGION_CODES } from '@shared/regions.js'
import { DEFAULT_UI_SCALE, UI_SCALE_VALUES } from '@shared/ui-scale.js'
import { parseKeys } from '../overlay/keys.js'

/**
 * @typedef {Object} Settings
 * @property {string | null} installDir  League install directory; null = auto-detect.
 * @property {string | null} regionOverride  Region code from `@shared/regions.js`; null = use the
 *   client's region.
 * @property {boolean} sidebarCollapsed
 * @property {number} uiScale  Interface size, one of `UI_SCALE_VALUES` in `@shared/ui-scale.js`.
 * @property {boolean} mayhemAutoSpells  In an ARAM: Mayhem champion select, set the most played
 *   summoner spells for the player's champion by itself (again after a swap). Off by default.
 * @property {boolean} mayhemAutoItems  In an ARAM: Mayhem champion select, import the champion's
 *   build as an item set in the client by itself (again after a swap). Off by default.
 * @property {boolean} itemSetDiversify  Item set import: skip a starting or core option that is the
 *   same items as one already in the set in another order. Off by default.
 * @property {boolean} mayhemChatNote  After an item set import in a champion select, post a short
 *   `celebration` line in the champion select chat. Off by default.
 * @property {number} togetherThreshold  How many of two players' recent games on the same team make
 *   them "often together" on the Current match page (2 to 10). 3 by default.
 * @property {'opgg' | 'arammayhem'} championInfoSource  Where the ARAM: Mayhem augments, tiers and
 *   combos come from on the Champion info page and in the overlay: OP.GG, or arammayhem.com. OP.GG
 *   by default.
 * @property {'opgg' | 'arammayhem'} buildSource  Where the ARAM: Mayhem build (items) comes from:
 *   on the Champion info page, for the item set import and for the item advice. A file saved
 *   before this existed takes the value of `championInfoSource`. OP.GG by default. The summoner
 *   spells always come from OP.GG (arammayhem.com has none).
 * @property {boolean} opggCombos  Show arammayhem.com's combos (and their comments) next to OP.GG's
 *   data too, on Champion info and in the overlay. Off by default; arammayhem.com data needs no
 *   setting.
 * @property {boolean} debugMode  Record what the app sends and receives, and why the automations
 *   act, to the debug log (Log page and a file). Off by default; nothing is recorded while off.
 * @property {boolean} checkUpdatesOnStart  Look for a newer version of the app shortly after it
 *   starts (one request to GitHub). On by default.
 * @property {boolean} postGameAutoOpen  Open the Post-game page by itself when a game ends. On by
 *   default.
 * @property {boolean} champSelectAutoOpen  Open the Champ select page by itself when a champion
 *   select starts. On by default.
 * @property {boolean} autoAcceptMatch  Accept the match when one is found ("Match found"), by itself.
 *   Off by default.
 * @property {number} autoAcceptDelay  Seconds to wait after the match is found before accepting
 *   (0 to 8; a ready check lasts about 12). 0 by default.
 * @property {boolean} autoHonor  After a game, honor one of the player's teammates (picked at random)
 *   in the client's vote. Off by default.
 * @property {'COOL' | 'SHOTCALLER' | 'HEART'} autoHonorType  The honor to give.
 * @property {number} autoHonorDelay  Seconds to wait after the honor vote appears before honoring
 *   (0 to 35). 0 by default.
 * @property {boolean} autoPlayAgain  After a game, go back to the lobby ("Play again") by itself.
 *   Off by default.
 * @property {number} autoPlayAgainDelay  Seconds to wait on the stats screen first (0 to 30).
 * @property {boolean} autoStartMatch  After a game, once back in the lobby, start the next queue
 *   (only as the leader, once per lobby). Off by default.
 * @property {number} autoStartDelay  Seconds to wait in the lobby first (0 to 30). 5 by default.
 * @property {boolean} autoRunes  In a champion select, put the champion's most played rune page in
 *   the client by itself. Off by default.
 * @property {boolean} augmentRecognition  In an ARAM: Mayhem game, read the augment choice off the
 *   display the game is on (screen capture) to know which augments are offered, and show the in-game
 *   overlay (stats and combos over the cards) for them. Off by default.
 * @property {boolean} itemAdvice  In a game, ask an AI model (Gemini) which items to consider and
 *   show them in the overlay. Needs the player's own API key. Off by default.
 * @property {string} aiApiKey  The player's Gemini API key (kept in this file, never logged).
 * @property {string} aiModel  The Gemini model to ask.
 * @property {'hold' | 'press'} adviceMode  The advice shows while the key is held (`hold`), or the
 *   key shows and hides it with each press (`press`).
 * @property {boolean} adviceAtStart  Show the advice on its own when a game starts, until the
 *   player uses the show key once.
 * @property {string} adviceKey  The key to hold to see the item advice in a game (`Tab`, the
 *   scoreboard's key, by default; `Alt+I` style combinations work).
 * @property {'keep' | 'D' | 'F'} flashKey  Which key Flash goes on when the app sets the
 *   player's spells: the first slot (D by default), the second (F), or wherever the player already
 *   has it.
 */

/** @type {Readonly<Settings>} */
export const DEFAULT_SETTINGS = Object.freeze({
  installDir: null,
  regionOverride: null,
  sidebarCollapsed: false,
  uiScale: DEFAULT_UI_SCALE,
  mayhemAutoSpells: false,
  mayhemAutoItems: false,
  itemSetDiversify: false,
  mayhemChatNote: false,
  postGameAutoOpen: true,
  checkUpdatesOnStart: true,
  championInfoSource: 'opgg',
  buildSource: 'opgg',
  opggCombos: false,
  debugMode: false,
  togetherThreshold: 3,
  autoAcceptMatch: false,
  autoAcceptDelay: 0,
  autoHonor: false,
  autoHonorType: 'HEART',
  autoHonorDelay: 0,
  autoPlayAgain: false,
  autoPlayAgainDelay: 5,
  autoStartMatch: false,
  autoStartDelay: 5,
  autoRunes: false,
  champSelectAutoOpen: true,
  augmentRecognition: false,
  itemAdvice: false,
  aiApiKey: '',
  aiModel: 'gemini-3.5-flash-lite',
  adviceMode: 'hold',
  adviceAtStart: false,
  adviceKey: 'Tab',
  flashKey: 'keep',
})

const fields = {
  // Empty or whitespace-only means "auto-detect".
  installDir: z
    .string()
    .max(1024)
    .nullable()
    .transform((value) => value?.trim() || null),
  regionOverride: z.enum(/** @type {[string, ...string[]]} */ ([...REGION_CODES])).nullable(),
  sidebarCollapsed: z.boolean(),
  uiScale: z.number().refine((value) => UI_SCALE_VALUES.includes(value), {
    message: 'Unknown interface size',
  }),
  mayhemAutoSpells: z.boolean(),
  mayhemAutoItems: z.boolean(),
  itemSetDiversify: z.boolean(),
  mayhemChatNote: z.boolean(),
  postGameAutoOpen: z.boolean(),
  checkUpdatesOnStart: z.boolean(),
  championInfoSource: z.enum(['opgg', 'arammayhem']),
  buildSource: z.enum(['opgg', 'arammayhem']),
  opggCombos: z.boolean(),
  debugMode: z.boolean(),
  togetherThreshold: z.number().int().min(2).max(10),
  autoAcceptMatch: z.boolean(),
  autoAcceptDelay: z.number().min(0).max(8),
  autoHonor: z.boolean(),
  autoHonorType: z.enum(['COOL', 'SHOTCALLER', 'HEART']),
  autoHonorDelay: z.number().min(0).max(35),
  autoPlayAgain: z.boolean(),
  autoPlayAgainDelay: z.number().min(0).max(30),
  autoStartMatch: z.boolean(),
  autoStartDelay: z.number().min(0).max(30),
  autoRunes: z.boolean(),
  champSelectAutoOpen: z.boolean(),
  augmentRecognition: z.boolean(),
  itemAdvice: z.boolean(),
  aiApiKey: z
    .string()
    .max(200)
    .transform((value) => value.trim()),
  aiModel: z
    .string()
    .trim()
    .regex(/^[\w.-]{1,80}$/),
  adviceMode: z.enum(['hold', 'press']),
  adviceAtStart: z.boolean(),
  adviceKey: z
    .string()
    .trim()
    .refine((value) => parseKeys(value) !== null, { message: 'Unknown key' }),
  flashKey: z.enum(['keep', 'D', 'F']),
}

/** Patch from the renderer: known keys only, each validated. */
const patchSchema = z.strictObject(fields).partial()

export class SettingsValidationError extends Error {
  /** @param {string[]} issues  Human-readable, one per problem. */
  constructor(issues) {
    super(`Invalid settings: ${issues.join('; ')}`)
    this.name = 'SettingsValidationError'
    this.issues = issues
  }
}

/**
 * Settings from untrusted file contents. Each field is validated on its own, so one bad value
 * falls back to its default without discarding the others. Unknown keys are dropped.
 *
 * @param {unknown} raw
 * @returns {Settings}
 */
export function parseSettings(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  /** @type {Record<string, unknown>} */
  const settings = { ...DEFAULT_SETTINGS }
  for (const [key, schema] of Object.entries(fields)) {
    if (!(key in source)) continue
    const result = schema.safeParse(/** @type {Record<string, unknown>} */ (source)[key])
    if (result.success) settings[key] = result.data
  }
  // Before the build had its own source, the one setting covered both: keep what the player chose.
  if (!('buildSource' in source)) settings.buildSource = settings.championInfoSource
  return /** @type {Settings} */ (settings)
}

/**
 * @param {unknown} patch
 * @returns {Partial<Settings>}
 * @throws {SettingsValidationError}
 */
export function validatePatch(patch) {
  const result = patchSchema.safeParse(patch)
  if (!result.success) {
    throw new SettingsValidationError(
      result.error.issues.map((issue) =>
        issue.path.length ? `${issue.path.join('.')}: ${issue.message}` : issue.message,
      ),
    )
  }
  return result.data
}

/**
 * JSON settings file. Load once at startup; `update` validates, saves and returns the new value.
 *
 * @param {{ filePath: string }} options
 */
export function createSettingsStore({ filePath }) {
  /** @type {Settings} */
  let current = { ...DEFAULT_SETTINGS }
  /** @type {Promise<void>} */
  let writing = Promise.resolve()

  /** Write to a temp file and rename over the real one, so a crash never leaves half a file. */
  async function write(/** @type {Settings} */ settings) {
    const temp = `${filePath}.tmp`
    await mkdir(dirname(filePath), { recursive: true })
    await writeFile(temp, `${JSON.stringify(settings, null, 2)}\n`, 'utf8')
    await rename(temp, filePath)
  }

  return {
    /** Read the file. Missing or unreadable files give defaults; never throws. */
    async load() {
      let raw = null
      try {
        raw = JSON.parse(await readFile(filePath, 'utf8'))
      } catch {
        // Missing or corrupt file: defaults. The next update overwrites it.
      }
      current = parseSettings(raw)
      return current
    },

    /** @returns {Settings} */
    get: () => current,

    /**
     * @param {unknown} patch  Untrusted (comes from the renderer).
     * @returns {Promise<Settings>}
     * @throws {SettingsValidationError} store and file are left unchanged.
     */
    async update(patch) {
      const patched = validatePatch(patch)
      const before = current
      const next = { ...current, ...patched }
      current = next
      // Serialise writes so concurrent updates cannot race on the temp file.
      const done = writing.then(() => write(next))
      writing = done.catch(() => {})
      try {
        await done
      } catch (error) {
        // Not saved: the settings stay as they were, so what the app uses is what the file holds.
        if (current === next) current = before
        throw error
      }
      return next
    },
  }
}

/** @typedef {ReturnType<typeof createSettingsStore>} SettingsStore */
