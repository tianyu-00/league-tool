# Roadmap

Work top to bottom. Details for the active item live in PLAN.md.

## M1 — LCU connection

- [ ] Find and parse the lockfile (path discovery, parsing)
- [ ] LCU REST client (basic auth, self-signed TLS limited to the LCU)
- [ ] LCU websocket with event subscription and event parsing
- [ ] Connection state machine: connect, detect client exit, auto-reconnect
- [ ] Expose connection status to the UI through the service layer

## M2 — Basic UI shell

- [ ] App layout and navigation
- [ ] Connection status indicator
- [ ] Current summoner and gameflow phase display
- [ ] Settings storage (region override, preferences)

## M3 — SGP foundation

- [ ] Obtain session/entitlement tokens via the LCU; handle expiry and refresh
- [ ] Region -> SGP server mapping
- [ ] SGP client with zod validation at the boundary, graceful failure
- [ ] Response cache and request rate limiter

## M4 — Match history

- [ ] Player lookup (name/tag -> PUUID)
- [ ] Match history list with pagination
- [ ] Match detail view
- [ ] Ranked info

## M5 — Features (one at a time, no gameplay automation)

- [ ] Champ select information view (e.g. teammates' history/ranks)
- [ ] Post-game summary
- [ ] Profile and stats views

## M6 — Polish and release

- [ ] Pick a real project name and rename (app-info, package.json, electron-builder.yml)
- [ ] App icon, tray, window state persistence
- [ ] Windows installer build and smoke test
