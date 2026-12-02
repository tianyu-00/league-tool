# Current plan

No active plan. M3 (SGP foundation) is done; next up is M4 (match history) in TODO.md.
Verified behaviour is documented in `docs/lcu.md` and `docs/sgp.md`.

## Carried over from M3

- Own region only: SGP hosts come from the client config, which only covers the player's own
  region. Looking up players on other regions needs verified hosts for those regions first. The
  stored `regionOverride` setting is unused until then.
- The region list (`src/shared/regions.js`) is only confirmed for `EUW`; `TW` and `VN` may have
  been merged into Southeast Asia. Chinese (Tencent) servers are out of scope.
- 429 responses from SGP were never seen; the limiter handles them defensively. Check their
  headers if one ever shows up.
- Match history currently returns a minimal summary per game; M4 extends the schema with
  participants and teams (field names are in `docs/sgp.md`).
- Profile icons are served by the LCU and need auth, so the renderer cannot load them directly.
  Options: a custom protocol handler in main, or proxying the image through IPC.
- Optional, small: cap the startup reconnect backoff lower (e.g. 4 s); M1 saw 7–15 s.
