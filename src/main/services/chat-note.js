import { APP_NAME } from '@shared/app-info.js'

/** @typedef {import('./settings-service.js').SettingsService} SettingsService */
/** @typedef {import('../lcu/client.js').LcuClient} LcuClient */

const CHAT_URI = '/lol-chat/v1/conversations'
// The message type for a local line that comes from no player (the owner's choice; `system` was
// tried and did not show either).
const MESSAGE_TYPE = 'celebration'

/** What each import is called in the line, in the order the line lists them. */
export const SETUP_LABELS = Object.freeze({
  spells: 'Summoner Spells',
  runes: 'Runes',
  items: 'Item Set',
})

/**
 * The one line for what was set up: `[League Tool] Ashe - Summoner Spells ✔, Runes ✔, Item Set ✔`,
 * only what worked, always in the same order.
 *
 * @param {(keyof typeof SETUP_LABELS)[]} done
 * @param {string | null | undefined} champion  Whose build it is, when known.
 */
export function setupLine(done, champion) {
  const order = /** @type {(keyof typeof SETUP_LABELS)[]} */ (Object.keys(SETUP_LABELS))
  const parts = order.filter((key) => done.includes(key)).map((key) => `${SETUP_LABELS[key]} ✔`)
  return `[${APP_NAME}] ${champion ? `${champion} - ` : ''}${parts.join(', ')}`
}

// The chat room of a champion select appears a moment after the champion select itself, and an
// import can finish before it does: look for it a few times.
const ROOM_TRIES = 6
const ROOM_WAIT_MS = 700
const sleep = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * A line in the champion select chat that something was set up, when the player asked for it
 * (Settings > Chat note). Nothing is sent outside a champion select, where there is no such room;
 * a failure here never fails what was imported.
 *
 * @param {{
 *   lcu: Pick<LcuClient, 'get' | 'post'>,
 *   settings: Pick<SettingsService, 'get'>,
 * }} deps
 * @returns {(text: string) => Promise<void>}
 */
export function createChatNote({ lcu, settings }) {
  return async function note(text) {
    try {
      if (!settings.get().mayhemChatNote) return
      let room = null
      for (let i = 0; i < ROOM_TRIES && !room; i++) {
        if (i > 0) await sleep(ROOM_WAIT_MS)
        const rooms = await lcu.get(CHAT_URI)
        room = Array.isArray(rooms) ? rooms.find((r) => r?.type === 'championSelect') : null
      }
      if (typeof room?.id !== 'string' || !/^[\w.@-]+$/.test(room.id)) return
      await lcu.post(`${CHAT_URI}/${room.id}/messages`, { body: text, type: MESSAGE_TYPE })
    } catch {
      // the chat is a courtesy
    }
  }
}
