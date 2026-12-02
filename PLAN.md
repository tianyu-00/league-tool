# Current plan

No active plan. M2 (basic UI shell) is done; next up is M3 (SGP foundation) in TODO.md.
Verified LCU behaviour is documented in `docs/lcu.md`.

## Carried over from M2

- Region override is stored and validated but has no effect until SGP lands in M3. The UI could
  show the client's own region from `/riotclient/region-locale` next to it.
- The region list (`src/shared/regions.js`) is only confirmed for `EUW`. Check the rest in M3;
  `TW` and `VN` may have been merged into Southeast Asia.
- Chinese (Tencent) servers are out of scope for now: separate client, accounts and backend, and
  they are chosen per server rather than per region. Revisit only if needed.
- Profile icons are served by the LCU (`/lol-game-data/assets/...`) and need auth, so the
  renderer cannot load them directly. Options: a custom protocol handler in main, or proxying the
  image through IPC.
- Optional, small: cap the startup reconnect backoff lower (e.g. 4 s) so the app connects sooner
  after the client launches (M1 saw 7–15 s).
