/**
 * IPC channel names shared by main, preload and renderer.
 * Keep this the single source of truth so the three sides cannot drift.
 */
export const IPC = Object.freeze({
  APP_GET_INFO: 'app:get-info',
  /** invoke -> 'disconnected' | 'connecting' | 'connected' */
  LCU_STATUS: 'lcu:status',
  /** main -> renderer push, same payload as LCU_STATUS */
  LCU_STATUS_CHANGED: 'lcu:status-changed',
  /** invoke -> Settings */
  SETTINGS_GET: 'settings:get',
  /** invoke(patch) -> { ok: true, settings } | { ok: false, issues: string[] } */
  SETTINGS_UPDATE: 'settings:update',
})
