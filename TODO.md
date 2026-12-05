# Roadmap

Work top to bottom. Details for the active item live in PLAN.md.

## M1 — LCU connection

- [x] Find and parse the lockfile (path discovery, parsing)
- [x] LCU REST client (basic auth, self-signed TLS limited to the LCU)
- [x] LCU websocket with event subscription and event parsing
- [x] Connection state machine: connect, detect client exit, auto-reconnect
- [x] Expose connection status to the UI through the service layer

## M2 — Basic UI shell

- [x] App layout and navigation
- [x] Connection status indicator
- [x] Current summoner and gameflow phase display
- [x] Settings storage (region override, preferences)

## M3 — SGP foundation

- [x] Obtain session/entitlement tokens via the LCU; handle expiry and refresh
- [x] Region -> SGP server mapping
- [x] SGP client with zod validation at the boundary, graceful failure
- [x] Response cache and request rate limiter

## M4 — Match history

- [x] Player lookup (name/tag -> PUUID)
- [x] Match history list with pagination
- [x] Match detail view
- [x] Ranked info

## Additional - Mayhem Aram Specific (Before M5)

- [x] Fetch Data from third party website for augment + build + summoner + ability leveling priority etc
- [x] Show data for the chosen champ, recommended augment tier list + recommended builds + recommended summoners + recommended ability priority
- [x] Auto import summoner
- [x] Auto import build
- [x] OCR Augment
- [x] Overlay Augment tier, pick rates and performance for the champion
- [x] Chat notification upon build import

## M5 — Features (one at a time, no gameplay automation)

- [x] Champ select information view (shipped as the Current match page: both teams, ranks, records,
      "often together")
- [x] Post-game summary
- [x] Profile and stats views (the Home page)

## After M5 (built at the owner's request; details in PLAN.md)

- [x] Automation tools: accept the match, honor a teammate, back to the lobby, set spells, item set
      and runes, start the next match; a compact title bar panel and Settings > Automation
- [x] Champion info for every mode (Mayhem, ARAM, Summoner's Rift, URF), with runes
- [x] Rewards page (rewards, missions, event hub)
- [x] Bench and champion pick panel for ARAM and ARAM: Mayhem
- [x] Update check, and a release workflow (push `main` to `publish`)
- [x] Dodge button: tried and removed (the client does not allow leaving a matchmade ARAM: Mayhem
      champion select; what was found is in PLAN.md)

## M6 — Polish and release

- [ ] Pick a real project name and rename (app-info, package.json, electron-builder.yml, `REPO` in
      app-info.js)
- [ ] App icon, tray, window state persistence
- [x] Windows installer build (made by the release workflow)
- [ ] Install the built app and smoke test it, including the augment text recogniser in the
      packaged copy
- [ ] Optional: sign the installer (Windows SmartScreen warns about the unsigned one)

## Next

- [ ] First test of Start the next match on a real queue
- [ ] Log page: app events shown in the app and kept in a file, so an installed copy has them
- [ ] Champion picker: tolerate typos
- [ ] Post-game: both-teams damage and healing comparison
- [ ] Augment overlay: offers of 1 or 2 cards, windowed games, an app started mid-game
- [ ] Rewards: try the missions claim and the Event hub's own claim when something is claimable
- [ ] Optional: faster reconnect backoff (M1 saw 7-15 s)
