# Current plan: M3 — SGP foundation

Goal: the main process can make authenticated, read-only SGP requests for the logged-in player's
region. Tokens come from the LCU, every response is validated with zod and normalised inside
`src/main/sgp`, requests go through a cache and a rate limiter, and every failure becomes a typed
error instead of a crash. One real endpoint (the first page of the player's own match history)
proves the whole path end to end; the full match history feature is M4.

Everything about SGP so far was written from memory. Step 0 checks it against the live client
before any app code depends on it.

## Steps

0. [done] Discovery on the live client; findings in `docs/sgp.md`. Summary:
   - Two hosts, both read from the client config through the LCU: `league_edge`
     (`euw-red.lol.sgp.pvp.net`, summoner lookup) and `player_platform_edge`
     (`euc1-red.pp.sgp.pvp.net`, match history). The second is per cluster, not per region.
   - Two tokens: the RSO access token from `/entitlements/v1/token` (60 min) for match history,
     and the league session token from `/lol-league-session/v1/league-session-token` (10 min)
     for summoner lookup.
   - Platform id from `/lol-chat/v1/me` (`EUW1`).
   - A missing token or a route on the wrong host gives `403 "RBAC: access denied"`, not 401. An
     unknown puuid gives 200 with no games. 429 was not provoked.
1. [done] `src/main/sgp/hosts.js`: which SGP host serves which endpoint.
   - Hosts come from the client config (`league_edge.url`, `player_platform_edge.url`), read by
     the service through the LCU and passed in; no hard-coded host table.
   - Each endpoint declares its host (`league` or `platform`) and token (`rso` or `session`).
   - Missing config -> typed `UNSUPPORTED_REGION` error, not a guessed host.
   - Own region only (see the decision below).
   - Test: endpoint -> host/token resolution, missing config.
2. [done] `src/main/sgp/tokens.js`: token provider for both tokens.
   - Takes an injected `fetchTokens()` (the service passes one that calls the LCU), so `sgp`
     never imports `lcu`.
   - Caches each token; refreshes shortly before its `exp` (the session token lasts only
     10 minutes); on a 403 refreshes once and retries once; concurrent callers share one
     in-flight fetch; `reset()` on LCU disconnect or account change.
   - Tokens are secrets: never logged, never sent to the renderer, only sent to SGP hosts.
   - Test: refresh before expiry, refresh-once on 403, single in-flight fetch, reset.
3. [done] `src/main/sgp/client.js`: HTTPS requests to SGP hosts.
   - Normal TLS verification (only the LCU connection relaxes it), bearer token, timeout.
   - Typed `SgpError` codes: `NO_TOKEN`, `UNSUPPORTED_REGION`, `HTTP` (with status),
     `RATE_LIMITED` (with retry-after), `TIMEOUT`, `NETWORK`, `INVALID_RESPONSE` (zod failure).
   - Each endpoint function = request + zod schema (`schemas.js`) + normalise to a JSDoc type
     (`types.js`). Raw responses never leave `src/main/sgp`.
   - Test: zod failure, 403 path, 429 path, normalised output.
4. [done] `src/main/sgp/cache.js` and `src/main/sgp/rate-limit.js`.
   - Cache: TTL per endpoint, keyed by host + path, identical in-flight requests share one fetch.
   - Rate limiter per host, conservative (a few requests per second), and a 429 pauses that host
     for `Retry-After`. No caller can loop over an endpoint without going through both.
   - Test: TTL expiry, in-flight dedupe, limiter spacing, 429 pause.
5. [done] First endpoint and service.
   - `getMatchHistoryPage(puuid, { start, count })` with a minimal schema (game ids and count
     only); the full match schema is M4.
   - `src/main/services/sgp-service.js` combines the LCU (tokens, hosts, platform id) and client
     state (puuid). It exposes `getStatus()`:
     `{ state: 'unavailable' | 'ok' | 'error', region, error? }`, checked once per login and on
     demand, never polled.
   - Clears tokens and cached data when the client disconnects or the account changes.
6. [done] UI, kept small:
   - Settings, region row: read-only, showing the client's region, e.g. "EUW (from the League
     client)", instead of the dropdown.
   - Settings, About: a "Remote data" row showing reachable / not available / the error in plain
     words, with a Check again button. New IPC `sgp:status`, `sgp:check`.
7. [done] Live check on Windows:
   - Status shows reachable on EUW; the first match history page parses.
   - Token refresh works across an expiry; a client restart resets tokens and recovers.
   - With the client logged out or closed, the status says so clearly without crashing, and
     recovers after login.
   - Nothing token-like appears in logs or reaches the renderer.

## Decision: own region only

The client config only gives the hosts for the player's own region, and the match history host is
per cluster (`euc1`), so other regions' hosts cannot be derived from the region name. M3 always
uses the client's own region and hosts. The `regionOverride` setting stays in the settings file
but is unused and no longer shown; revisit in M4 when looking up players on other regions, with
verified hosts for those regions.

## Notes

- SGP is undocumented and can change without notice. All requests are read-only and made for
  the logged-in player; nothing automates gameplay. The Riot public Web API stays out (decided).
- Open-source League client tools can be read as a reference for the token flow and endpoints;
  don't copy code, and don't name them in the repo.
- Carried over from M2:
  - Profile icons are served by the LCU and need auth, so the renderer cannot load them directly.
    Options: a custom protocol handler in main, or proxying the image through IPC.
  - Optional, small: cap the startup reconnect backoff lower (e.g. 4 s); M1 saw 7–15 s.
- See `docs/lcu.md` for verified LCU behaviour.

## Done when

- Tests above pass, lint and format are clean, `npm run build` works.
- Step 0 findings are in `docs/sgp.md`; live check (step 7) done on a real client.
- TODO.md M3 boxes checked, CHANGELOG bumped to 0.4.0, this file cleared.
