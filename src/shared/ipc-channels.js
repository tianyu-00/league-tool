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
  /** invoke -> LogEntry[]: the debug log's entries of this run (see debug/logger.js) */
  LOG_ENTRIES: 'log:entries',
  /** main -> renderer push: LogEntry[], new entries in batches */
  LOG_PUSHED: 'log:pushed',
  /** main -> renderer push: the list was cleared */
  LOG_CLEARED: 'log:cleared',
  /** invoke -> void: empty the list (the files are kept) */
  LOG_CLEAR: 'log:clear',
  /** invoke -> string: opens the folder with the log files; an error text, or '' */
  LOG_OPEN_FOLDER: 'log:open-folder',
  /** invoke -> { ok: true } | { ok: false, error }: debug mode only, fills Champion info, Current
   * match and Post-game with the last finished game (see services/sample-service.js) */
  SAMPLE_LOAD: 'sample:load',
  /** invoke -> UpdateState: what the update check knows (see update-service.js) */
  UPDATE_STATE: 'update:state',
  /** main -> renderer push, same payload as UPDATE_STATE */
  UPDATE_CHANGED: 'update:changed',
  /** invoke -> UpdateState after asking GitHub again */
  UPDATE_CHECK: 'update:check',
  /** invoke -> UpdateState: downloads the newer version (progress arrives as UPDATE_CHANGED) */
  UPDATE_DOWNLOAD: 'update:download',
  /** invoke: closes the app and installs the downloaded version */
  UPDATE_INSTALL: 'update:install',
  /** invoke -> { state, region, error } (SgpStatus) */
  SGP_STATUS: 'sgp:status',
  /** main -> renderer push, same payload as SGP_STATUS */
  SGP_STATUS_CHANGED: 'sgp:status-changed',
  /** invoke -> SgpStatus after checking again */
  SGP_CHECK: 'sgp:check',
  /** invoke(riotId) -> { ok: true, player } | { ok: false, error: { code, message } } */
  PLAYER_LOOKUP: 'player:lookup',
  /** invoke(puuid?) -> same as PLAYER_LOOKUP; no puuid = the logged-in player */
  PLAYER_GET: 'player:get',
  /** invoke(puuid) -> { ok: true, ranked } | { ok: false, error } */
  PLAYER_RANKED: 'player:ranked',
  /** invoke({ puuid, start, count }) -> { ok: true, games, hasMore } | { ok: false, error } */
  MATCH_HISTORY: 'match-history:get',
  /** invoke(kind) -> { [id]: name } in the client's language */
  GAME_DATA_NAMES: 'game-data:names',
  /** invoke() -> { [augmentId]: 'silver' | 'gold' | 'prismatic' } */
  GAME_DATA_AUGMENT_RARITIES: 'game-data:augment-rarities',
  GAME_DATA_CHAMPION_ALIASES: 'game-data:champion-aliases',
  /**
   * invoke -> { active, queueId, mayhem, championId, phase } (ChampSelectState): the champion
   * select the player is in, and whether it is an ARAM: Mayhem one.
   */
  CHAMP_SELECT_STATE: 'champ-select:state',
  /** main -> renderer push, same payload as CHAMP_SELECT_STATE */
  CHAMP_SELECT_CHANGED: 'champ-select:changed',
  /** invoke -> { source, queueId, players } (MatchRoster): the ten players of the current match */
  MATCH_ROSTER_STATE: 'match-roster:state',
  /** main -> renderer push, same payload as MATCH_ROSTER_STATE */
  MATCH_ROSTER_CHANGED: 'match-roster:changed',
  /** invoke(championId, { mode, position?, index? }) -> { ok: true, title } | { ok: false, error }. Sets a rune page. */
  RUNES_IMPORT: 'runes:import',
  /** invoke(championId) -> { ok: true } | { ok: false, error }. Chooses from the champions on offer. */
  CHAMPION_PICK: 'champion:pick',
  /** invoke(championId) -> { ok: true } | { ok: false, error }. Swaps with a champion on the bench. */
  BENCH_SWAP: 'bench:swap',
  /**
   * invoke() -> { ok: true, grants, missions, events, failed } | { ok: false, error }. What the
   * client holds for the player to claim: rewards to pick, missions to collect, event rewards.
   */
  REWARDS_LIST: 'rewards:list',
  /**
   * invoke({ kind: 'grant' | 'mission' | 'event', items: [{ id, choices? }] }) ->
   * { ok: true, results: [{ id, ok, message? }] } | { ok: false, error }
   */
  REWARDS_CLAIM: 'rewards:claim',
  /** invoke -> { status, summary, seq } (PostGameState): the last finished game */
  POST_GAME_STATE: 'post-game:state',
  /** main -> renderer push, same payload as POST_GAME_STATE */
  POST_GAME_CHANGED: 'post-game:changed',
  /**
   * invoke(championId) -> { ok: true, championId, tier, build, augments, combos, unavailable }
   * | { ok: false, error }. ARAM: Mayhem data for one champion; a part that failed to load is
   * null and named in `unavailable`.
   */
  MAYHEM_CHAMPION: 'mayhem:champion',
  /**
   * invoke({ championId, mode: 'aram' | 'rift' | 'urf', position? }) -> { ok: true, championId, mode,
   * position, positions, build } | { ok: false, error }. A champion's build in a mode.
   */
  CHAMPION_BUILD: 'champion:build',
  /** invoke() -> { ok: true, tiers: [{ championId, tier, rank }] } | { ok: false, error } */
  MAYHEM_TIERS: 'mayhem:tiers',
  /**
   * invoke(championId) -> { ok: true, ...ArenaChampion } | { ok: false, error }. A champion in Arena:
   * placements, build, augments (pick rates) and teammates that fit (see stats/types.js).
   */
  ARENA_CHAMPION: 'arena:champion',
  /** invoke() -> { ok: true, tiers: [{ championId, tier, rank }] } | { ok: false, error } */
  ARENA_TIERS: 'arena:tiers',
  /**
   * invoke({ spell1Id, spell2Id }) -> { ok: true, changed } | { ok: false, error }. Sets the
   * player's summoner spells during an ARAM: Mayhem champion select.
   */
  MAYHEM_APPLY_SPELLS: 'mayhem:apply-spells',
  MAYHEM_IMPORT_ITEM_SET: 'mayhem:import-item-set',
  OVERLAY_STATE: 'overlay:state',
  /** main -> overlay window push, same payload as OVERLAY_STATE */
  OVERLAY_CHANGED: 'overlay:changed',
  /** overlay window -> main: the item advice now showing */
  ADVICE_STATE: 'advice:state',
  /** renderer -> main: test the AI connection with the saved key and model */
  AI_TEST: 'ai:test',
  /** main -> overlay window push, same payload as ADVICE_STATE */
  ADVICE_CHANGED: 'advice:changed',
  AUGMENT_STATE: 'augments:state',
  /** main -> renderer push, same payload as AUGMENT_STATE */
  AUGMENT_CHANGED: 'augments:changed',
  /**
   * invoke({ gameId, gameVersion, gameType, queueId, endedAt }) ->
   * { ok: true, replay: { gameId, state, progress }, block } | { ok: false, error }
   */
  REPLAY_GET: 'replay:get',
  /** invoke(gameId) -> { ok: true } | { ok: false, error }; progress via REPLAY_CHANGED */
  REPLAY_DOWNLOAD: 'replay:download',
  /** invoke(gameId) -> { ok: true } | { ok: false, error }; the client starts the replay */
  REPLAY_WATCH: 'replay:watch',
  /** invoke -> { ok: true } | { ok: false, error } */
  REPLAY_OPEN_FOLDER: 'replay:open-folder',
  /** main -> renderer push: { gameId, state, progress } */
  REPLAY_CHANGED: 'replay:changed',
})
