# Current plan

No active plan. M2 (basic UI shell) is done; next up is M3 (SGP foundation) in TODO.md.
Verified LCU behaviour is documented in `docs/lcu.md`.

## Carried over from M2

- Region override is stored and validated but has no effect until SGP lands in M3. The UI could
  show the client's own region from `/riotclient/region-locale` next to it.
- Profile icons are served by the LCU (`/lol-game-data/assets/...`) and need auth, so the
  renderer cannot load them directly. Options: a custom protocol handler in main, or proxying the
  image through IPC.
- Optional, small: cap the startup reconnect backoff lower (e.g. 4 s) so the app connects sooner
  after the client launches (M1 saw 7–15 s).
