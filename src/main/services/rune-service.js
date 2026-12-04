/** @typedef {import('./game-data-service.js').GameDataService} GameDataService */
/** @typedef {import('./settings-service.js').SettingsService} SettingsService */
/** @typedef {import('../stats/index.js').StatsClient} StatsClient */
/** @typedef {import('../lcu/client.js').LcuClient} LcuClient */

import { APP_NAME } from '@shared/app-info.js'
import { parseBuildRequest } from '@shared/modes.js'
import { createChatNote, setupLine } from './chat-note.js'

/**
 * @template T
 * @typedef {({ ok: true } & T) | { ok: false, error: { code: string, message: string } }} Result
 */

const PAGES_URI = '/lol-perks/v1/pages'
const INVENTORY_URI = '/lol-perks/v1/inventory'
/** The app's own pages are named after it, like its item sets. */
export const PAGE_PREFIX = `${APP_NAME} - `
// Names longer than the client takes are cut.
const MAX_NAME = 25

const fail = (/** @type {string} */ code, /** @type {string} */ message) => ({
  ok: /** @type {const} */ (false),
  error: { code, message },
})

/**
 * Which rune page to write: the app's own from before, else a new one when the client has room,
 * else the last page in the list (the player said any page may be used). The page is renamed after
 * the app when it is written, so after the first time it is the app's own and no other page is
 * touched.
 *
 * @param {{ id: number, name: string, isEditable?: boolean, order?: number }[]} pages
 * @param {{ canAddCustomPage?: boolean } | null} inventory
 * @returns {{ kind: 'update', id: number } | { kind: 'create' } | { kind: 'none' }}
 */
export function pickPage(pages, inventory) {
  const editable = pages.filter((p) => p.isEditable !== false)
  const own = editable.find((p) => typeof p.name === 'string' && p.name.startsWith(PAGE_PREFIX))
  if (own) return { kind: 'update', id: own.id }
  if (inventory?.canAddCustomPage) return { kind: 'create' }
  // The last by the order the client gives them.
  const last = [...editable].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).at(-1)
  return last ? { kind: 'update', id: last.id } : { kind: 'none' }
}

/**
 * Puts a champion's most played rune page (OP.GG) in the client. The same click you would make in
 * the rune editor, in the champion select. It writes the app's own page; the first time, with no
 * room for a new page, it takes the last page in the list (see `pickPage`).
 *
 * @param {{
 *   lcu: Pick<LcuClient, 'get' | 'put' | 'post'>,
 *   gameData: Pick<GameDataService, 'names'>,
 *   stats: Pick<StatsClient, 'opgg'>,
 *   settings: Pick<SettingsService, 'get'>,
 * }} deps
 */
export function createRuneService({ lcu, gameData, stats, settings }) {
  const note = createChatNote({ lcu, settings })
  // The client's pages are changed one request at a time.
  /** @type {Promise<unknown>} */
  let queue = Promise.resolve()

  /**
   * @param {number} championId
   * @param {{ opgg: 'aram' | 'ranked' | 'urf', position: string | null }} target
   * @param {boolean} announce  Say so in the champion select chat (when that is turned on).
   * @param {number} index  Which of the most played pages: 0 is the most played.
   * @returns {Promise<Result<{ title: string, page: number | null }>>}
   */
  async function run(championId, target, announce, index) {
    let build
    try {
      build = await stats.opgg.getBuild(championId, {
        mode: target.opgg,
        position: target.position,
      })
    } catch {
      return fail('UNAVAILABLE', 'Could not load the runes from the stats site.')
    }
    const page = build.runePages[index]
    if (!page) return fail('UNAVAILABLE', 'The stats site has no runes for this champion.')
    try {
      const [pages, inventory, names] = await Promise.all([
        lcu.get(PAGES_URI),
        lcu.get(INVENTORY_URI).catch(() => null),
        gameData.names('champion'),
      ])
      if (!Array.isArray(pages))
        return fail('FAILED', 'Could not read your rune pages, so none were changed.')
      const slot = pickPage(pages, inventory)
      if (slot.kind === 'none') return fail('NO_PAGE', 'There is no rune page the app can change.')
      const title = `${PAGE_PREFIX}${names[championId] ?? championId}`.slice(0, MAX_NAME)
      const body = {
        name: title,
        primaryStyleId: page.primaryStyleId,
        subStyleId: page.subStyleId,
        selectedPerkIds: page.perkIds,
        current: true,
      }
      if (slot.kind === 'update') await lcu.put(`${PAGES_URI}/${slot.id}`, body)
      else await lcu.post(PAGES_URI, body)
      if (announce) await note(setupLine(['runes'], names[championId]))
      return { ok: true, title, page: slot.kind === 'update' ? slot.id : null }
    } catch {
      return fail('FAILED', 'The League client did not accept the rune page.')
    }
  }

  /**
   * @param {unknown} championId
   * @param {{ opgg: 'aram' | 'ranked' | 'urf', position: string | null }} target
   * @param {{ announce?: boolean, index?: number }} [options]  announce: put a line in the champion
   *   select chat (when the player turned that on); false when the caller sends one line for
   *   several imports. index: which of the most played pages (0 by default).
   * @returns {Promise<Result<{ title: string, page: number | null }>>}
   */
  function importRunes(championId, target, { announce = true, index = 0 } = {}) {
    if (!Number.isInteger(championId) || /** @type {number} */ (championId) < 1) {
      return Promise.resolve(fail('INVALID_INPUT', 'Invalid champion.'))
    }
    const result = queue.then(() =>
      run(/** @type {number} */ (championId), target, announce, index),
    )
    queue = result.catch(() => {})
    return result
  }

  return {
    importRunes,

    /**
     * The same for a mode the page chose (`aram`, `rift` with a role, `urf`) and one of the
     * champion's most played pages.
     *
     * @param {unknown} championId
     * @param {unknown} request  `{ mode, position?, index? }`, validated here.
     * @returns {Promise<Result<{ title: string, page: number | null }>>}
     */
    importRunesFor(championId, request) {
      const { mode, position, index = 0 } = /** @type {any} */ (request ?? {})
      const asked = parseBuildRequest(mode, position)
      if (
        !asked ||
        (asked.mode.positional && !asked.position) ||
        !Number.isInteger(index) ||
        index < 0 ||
        index > 49
      ) {
        return Promise.resolve(fail('INVALID_INPUT', 'Invalid request.'))
      }
      return importRunes(championId, { opgg: asked.mode.opgg, position: asked.position }, { index })
    },
  }
}

/** @typedef {ReturnType<typeof createRuneService>} RuneService */
