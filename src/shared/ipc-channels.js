/**
 * IPC channel names shared by main, preload and renderer.
 * Keep this the single source of truth so the three sides cannot drift.
 */
export const IPC = Object.freeze({
  APP_GET_INFO: 'app:get-info',
  /** invoke -> { status, summoner, phase } (ClientState) */
  CLIENT_STATE: 'client:state',
  /** main -> renderer push, same payload as CLIENT_STATE */
  CLIENT_STATE_CHANGED: 'client:state-changed',
  /** invoke -> Settings */
  SETTINGS_GET: 'settings:get',
  /** invoke(patch) -> { ok: true, settings } | { ok: false, issues: string[] } */
  SETTINGS_UPDATE: 'settings:update',
  /** invoke -> { state, region, error } (SgpStatus) */
  SGP_STATUS: 'sgp:status',
  /** main -> renderer push, same payload as SGP_STATUS */
  SGP_STATUS_CHANGED: 'sgp:status-changed',
  /** invoke -> SgpStatus after checking again */
  SGP_CHECK: 'sgp:check',
})
