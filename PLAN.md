# Current plan: M2 — Basic UI shell

Goal: a real app shell instead of a centred status line. The window has navigation, a
persistent connection indicator, shows who is logged in and what the client is doing (gameflow
phase), and has a settings page whose values are stored on disk and used by the main process.

## Steps

1. [done] `src/main/settings/store.js`: settings persisted as JSON in `app.getPath('userData')`.
   - Shape (zod schema, JSDoc typedef): `installDir: string | null`,
     `regionOverride: string | null`, `sidebarCollapsed: boolean`. Keep it small; add fields when
     a feature needs them.
   - Missing file -> defaults. Corrupt file or invalid values -> defaults for the bad fields, keep
     the rest, never crash. Write atomically (temp file + rename).
   - `src/shared/regions.js`: list of region codes (`EUW`, `NA`, `KR`, …) used to validate
     `regionOverride` and to fill the settings dropdown. The region -> SGP host map stays for M3.
   - `update(patch)` validates the patch (known keys only, valid values) before merging and
     saving; this is where untrusted input from the renderer gets checked.
   - Test: load with missing / corrupt / partially invalid file, save then load round trip,
     invalid patch rejected without changing the stored settings.
2. [done] `src/main/services/settings-service.js`: `get()`, `update(patch)` (validated), `onChange`.
   Changing `installDir` is passed to the LCU connection so the next lookup checks that
   directory first (fixes the slow non-default install case from M1).
3. `src/main/services/client-state-service.js`: one snapshot of what the UI needs from the LCU:
   `status`, `phase: string | null` and
   `summoner: { gameName, tagLine, puuid, summonerLevel, profileIconId } | null`.
   - On `connected`: fetch `/lol-summoner/v1/current-summoner` and
     `/lol-gameflow/v1/gameflow-phase`. Right after the client starts these can fail (404 before
     login, plugins not ready): retry a few times with a short delay, then wait for events.
   - Keep it current from websocket events (`/lol-gameflow/v1/gameflow-phase`,
     `/lol-summoner/v1/current-summoner`); on `disconnected` reset summoner and phase to null.
   - Normalise LCU data into the snapshot shape here; raw LCU objects do not leave the service.
   - Test: snapshot updates from connect, events and disconnect (fake connection + fake client).
4. [partly done: settings IPC] IPC + preload: replace `lcu:status` / `lcu:status-changed` with `client:state` (invoke) and
   `client:state-changed` (push), carrying the whole snapshot; `settings:get` and
   `settings:update`. Preload exposes `getClientState`, `onClientStateChange`, `getSettings`,
   `updateSettings`. Validate `settings:update` input in main, never trust the renderer.
5. [done, Home shows empty summoner/phase until steps 3–4] Renderer shell:
   - Layout: fixed-width navigation sidebar on the left, full-height; main content fills the rest
     on the right and scrolls on its own. Tailwind only. Pages: Home and Settings, with disabled
     placeholders for later milestones (Match history). Page switching is plain React state; no
     router dependency until there is a real need (deep links, history).

     ```
     ┌──────────────┬──────────────────────────────────────┐
     │ League Tool  │                                      │
     │              │                                      │
     │ ▸ Home       │            page content              │
     │   Settings   │                                      │
     │   Match hist.│                                      │
     │  (disabled)  │                                      │
     │              │                                      │
     │ ● Connected  │                                      │
     └──────────────┴──────────────────────────────────────┘
     ```

   - Collapsible sidebar: a toggle button collapses it to a narrow icon-only rail and expands it
     again. Collapsed, nav items show only their icon (with a tooltip and an `aria-label`), and
     the connection indicator shows only its coloured dot. The state is saved as the
     `sidebarCollapsed` setting so it survives restarts. Width change is animated with a short
     Tailwind transition. Icons are small inline SVG components; no icon library for now.

     ```
     ┌────┬────────────────────────────────────────────────┐
     │ ≡  │                                                │
     │    │                                                │
     │ ⌂  │                 page content                   │
     │ ⚙  │                                                │
     │ ☰  │                                                │
     │    │                                                │
     │ ●  │                                                │
     └────┴────────────────────────────────────────────────┘
     ```

   - Connection indicator in the sidebar footer: dot + text for the three states, visible on every
     page.
   - Home: summoner `gameName#tagLine`, level, and the current gameflow phase in readable form
     (`None` -> "Idle", `Lobby`, `Matchmaking`, `ChampSelect`, `InProgress`, `EndOfGame`, …,
     unknown values shown as-is). Empty state when not connected.
   - Settings: install directory (text field, empty = auto-detect) and region override
     (dropdown, "Auto (from client)" = null). Save button, inline validation errors.
6. Live check on Windows: login state and phase update while creating/leaving a lobby and
   entering/leaving queue; settings (including the collapsed sidebar) survive an app restart; a
   wrong install dir does not break detection (falls back to auto).

## Notes

- Profile icons are served by the LCU (`/lol-game-data/assets/...`) and need auth, so the
  renderer cannot load them directly. Out of scope for M2; later options are a custom protocol
  handler in main or proxying the image through IPC.
- Region override has no effect until M3 (SGP); M2 only stores and validates it. The UI can show
  the client's own region from `/riotclient/region-locale` next to it.
- Optional, small: cap the startup reconnect backoff lower (e.g. 4 s) so the app connects sooner
  after the client launches (M1 saw 7–15 s).
- See `docs/lcu.md` for verified LCU behaviour.

## Done when

- Tests above pass, lint and format are clean, `npm run build` works.
- Live check (step 6) done on a real client.
- TODO.md M2 boxes checked, CHANGELOG bumped to 0.3.0, this file cleared.
