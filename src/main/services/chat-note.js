import { APP_NAME } from '@shared/app-info.js'

/** @typedef {import('./settings-service.js').SettingsService} SettingsService */
/** @typedef {import('../lcu/client.js').LcuClient} LcuClient */

const CHAT_URI = '/lol-chat/v1/conversations'
// The client's own message type for a line that comes from no player. (`celebration` was tried first:
// the client stores such a line but its chat window did not show it.)
const MESSAGE_TYPE = 'system'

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
      const rooms = await lcu.get(CHAT_URI)
      const room = Array.isArray(rooms) ? rooms.find((r) => r?.type === 'championSelect') : null
      if (typeof room?.id !== 'string' || !/^[\w.@-]+$/.test(room.id)) return
      await lcu.post(`${CHAT_URI}/${room.id}/messages`, { body: text, type: MESSAGE_TYPE })
    } catch {
      // the chat is a courtesy
    }
  }
}
