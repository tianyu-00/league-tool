/** @typedef {import('./settings-service.js').SettingsService} SettingsService */
/** @typedef {import('../lcu/client.js').LcuClient} LcuClient */

const CHAT_URI = '/lol-chat/v1/conversations'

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
      await lcu.post(`${CHAT_URI}/${room.id}/messages`, { body: text, type: 'celebration' })
    } catch {
      // the chat is a courtesy
    }
  }
}
