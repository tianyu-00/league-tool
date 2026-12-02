/**
 * IPC channel names shared by main, preload and renderer.
 * Keep this the single source of truth so the three sides cannot drift.
 */
export const IPC = Object.freeze({
  APP_GET_INFO: 'app:get-info',
})
