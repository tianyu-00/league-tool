# Current plan: M3 — SGP foundation

Goal: the main process can make authenticated, read-only SGP requests for the logged-in player's
region. Tokens come from the LCU, every response is validated with zod and normalised inside
`src/main/sgp`, requests go through a cache and a rate limiter, and every failure becomes a typed
error instead of a crash. One real endpoint (the first page of the player's own match history)
proves the whole path end to end; the full match history feature is M4.

Everything about SGP so far was written from memory. Step 0 checks it against the live client
before any app code depends on it.

## Steps

0. Discovery on the live client (throwaway scripts in the scratchpad, no app code yet). Record
   findings in `docs/sgp.md`, like `docs/lcu.md`. Candidates to check, all unverified:
   - Tokens via the LCU: `/entitlements/v1/token` (access token + entitlements token) and
     `/lol-league-session/v1/league-session-token` (seen as a websocket event in M1). For each:
     shape, lifetime (JWT `exp`, decoded without verifying), and which SGP endpoints accept it.
   - Platform id for the session (e.g. `EUW1`): `/lol-platform-config/v1/namespaces/LoginDataPacket/platformId`,
     `/lol-chat/v1/me`, or `/riotclient/region-locale`. Whether the client config exposes SGP
     hosts directly, which would beat a static table.
   - Host naming, e.g. `https://euw-red.lol.sgp.pvp.net`.
   - One endpoint: `/match-history-query/v1/products/lol/player/{puuid}/SUMMARY?startIndex=0&count=1`.
   - Error shapes for a missing/expired token (401/403), unknown resource (404) and rate limiting
     (429, `Retry-After`).
   - Rules for the scripts: never print tokens (status codes, header names and JSON keys only);
     a handful of requests, spaced out, no loops; normal TLS verification for SGP.
   - If the candidates do not work, stop and revise this plan before writing app code.
1. `src/main/sgp/regions.js`: region/platform -> SGP host mapping.
   - Built from what step 0 finds (client config if available, otherwise a static table).
   - `regionOverride` from settings wins over the client's region.
   - Unknown region -> typed `UNSUPPORTED_REGION` error, not a guessed host.
   - Fix `src/shared/regions.js` to the confirmed codes (check whether `TW`/`VN` are now part of
     Southeast Asia). Chinese (Tencent) servers stay out of scope.
   - Test: mapping, override, unknown region.
2. `src/main/sgp/tokens.js`: token provider.
   - Takes an injected `fetchTokens()` (the service passes one that calls the LCU), so `sgp`
     never imports `lcu`.
   - Caches tokens; refreshes shortly before `exp`; on a 401 refreshes once and retries once;
     concurrent callers share one in-flight fetch; `reset()` on LCU disconnect or account change.
   - Tokens are secrets: never logged, never sent to the renderer, only sent to SGP hosts.
   - Test: refresh before expiry, refresh-once on 401, single in-flight fetch, reset.
3. `src/main/sgp/client.js`: HTTPS requests to SGP hosts.
   - Normal TLS verification (only the LCU connection relaxes it), bearer token, timeout.
   - Typed `SgpError` codes: `NO_TOKEN`, `UNSUPPORTED_REGION`, `HTTP` (with status),
     `RATE_LIMITED` (with retry-after), `TIMEOUT`, `NETWORK`, `INVALID_RESPONSE` (zod failure).
   - Each endpoint function = request + zod schema (`schemas.js`) + normalise to a JSDoc type
     (`types.js`). Raw responses never leave `src/main/sgp`.
   - Test: zod failure, 401 path, 429 path, normalised output.
4. `src/main/sgp/cache.js` and `src/main/sgp/rate-limit.js`.
   - Cache: TTL per endpoint, keyed by host + path, identical in-flight requests share one fetch.
   - Rate limiter per host, conservative (a few requests per second), and a 429 pauses that host
     for `Retry-After`. No caller can loop over an endpoint without going through both.
   - Test: TTL expiry, in-flight dedupe, limiter spacing, 429 pause.
5. First endpoint and service.
   - `getMatchHistoryPage(puuid, { start, count })` with a minimal schema (game ids and count
     only); the full match schema is M4.
   - `src/main/services/sgp-service.js` combines the LCU (tokens), client state (puuid, region)
     and settings (region override). It exposes `getStatus()`:
     `{ state: 'unavailable' | 'ok' | 'error', region, error? }`, checked once per login and on
     demand, never polled.
   - Clears tokens and cached data when the client disconnects or the account changes.
6. UI, kept small:
   - Settings, region row: the "Auto" option names the detected region, e.g. "Auto (EUW)".
   - Settings, About: a "Remote data" row showing reachable / not available / the error in plain
     words, with a Check again button. New IPC `sgp:status`, `sgp:check`.
7. Live check on Windows:
   - Status shows reachable on EUW; the first match history page parses.
   - Token refresh works across an expiry; a client restart resets tokens and recovers.
   - A wrong region override shows a clear error without crashing; switching back recovers.
   - Nothing token-like appears in logs or reaches the renderer.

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
