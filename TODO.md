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

- [ ] Champ select information view (e.g. teammates' history/ranks)
- [ ] Post-game summary
- [ ] Profile and stats views

## M6 — Polish and release

- [ ] Pick a real project name and rename (app-info, package.json, electron-builder.yml)
- [ ] App icon, tray, window state persistence
- [ ] Windows installer build and smoke test
