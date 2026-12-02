# Current plan: M1 — LCU connection

Goal: the main process can find a running League client, authenticate against the LCU, receive
websocket events, and recover when the client restarts. No UI beyond a status value yet.

## Steps

1. [done] `src/main/lcu/lockfile.js`: locate the lockfile and parse `name:pid:port:password:protocol`.
   - Find the install dir: default `C:\Riot Games\League of Legends\lockfile`, with a configurable
     override. Fall back to reading the `LeagueClientUx` process command line
     (`--app-port`, `--remoting-auth-token`) if the lockfile is missing.
   - Test: parsing (valid, malformed, trailing newline).
2. [done] `src/main/lcu/client.js`: REST client over `https://127.0.0.1:{port}` with basic auth
   (`riot:{password}`), JSON in/out, TLS verification relaxed for this local host only.
   Typed errors for "not connected" and non-2xx.
3. [done] `src/main/lcu/socket.js`: `wss://127.0.0.1:{port}` with the same auth, subscribe to
   `OnJsonApiEvent`, parse frames `[8, "OnJsonApiEvent", {uri, eventType, data}]` into events.
   - Test: event frame parsing, including malformed frames being ignored.
4. [done] `src/main/lcu/connection.js`: state machine `disconnected -> connecting -> connected`;
   poll for the lockfile while disconnected, detect socket close, reconnect with backoff.
   - Test: reconnect behaviour with a fake lockfile source and fake socket (inject dependencies).
5. `src/main/services/connection-service.js`: wraps the connection, emits status changes.
6. IPC: `lcu:status` invoke + `lcu:status-changed` push event (add to `src/shared/ipc-channels.js`);
   expose `getConnectionStatus` / `onConnectionStatusChange` in preload; render the status in
   `App.jsx` as a plain text indicator.

## Notes

- Linux dev box cannot run the client: develop against a fake lockfile and a local mock server.
- Verified on a live Windows client (2026-12-02):
  - Lockfile at `<install dir>\lockfile`, format `LeagueClient:<pid>:<port>:<password>:https`,
    no trailing newline. Readable while the client holds it (open with shared read/write).
  - `C:\ProgramData\Riot Games\Metadata\league_of_legends.live\league_of_legends.live.lockfile`
    exists but is empty; ignore it.
  - `LeagueClientUx.exe` args include `--app-port`, `--remoting-auth-token`,
    `--install-directory` and `--region`. Each argument is quoted whole
    (`"--install-directory=C:\Riot Games\League of Legends"`). Its command line also carries Riot
    Client tokens: never log it.
  - `--remoting-auth-token` differs from the lockfile password, but the LCU accepts both.
  - Reading the command line via PowerShell CIM takes ~0.5 s, so it is only a fallback.
  - Basic auth `riot:<password>` works over `https://127.0.0.1:<port>`; `/riotclient/region-locale`
    returns `{ region: 'EUW', webRegion: 'euw', locale, webLanguage }`.
  - The LCU certificate chains to a Riot root CA (`SELF_SIGNED_CERT_IN_CHAIN`). The client
    relaxes verification on its own agent only; pinning that root CA is a possible hardening.
  - Websocket: subprotocol `wamp`, same basic auth. First message is a welcome frame
    `[0, sessionId, 1, server]`. After `[5, "OnJsonApiEvent"]`, events arrive as text frames
    `[8, "OnJsonApiEvent", { uri, eventType, data }]`; `Delete` carries `data: null`.
  - Event volume: ~150 distinct URIs in a few minutes of lobby create/leave, mostly noise
    (client-config, settings, chat). Consumers should filter by URI prefix.
  - Useful events seen: `/lol-gameflow/v1/gameflow-phase` (string, e.g. `Lobby`/`None`),
    `/lol-gameflow/v1/session`, `/lol-lobby/v2/lobby`, `/lol-summoner/v1/current-summoner/...`,
    and `/lol-league-session/v1/league-session-token` (likely relevant to SGP auth in M3).
  - Client restart: the lockfile is removed on exit and rewritten on launch with a new port and
    password. The new lockfile appears a few seconds before the LCU accepts connections, so the
    first socket attempts are refused (retried with backoff, status stays `connecting`). Live run:
    exit detected immediately, reconnected ~7 s after the lockfile appeared.
  - A lockfile whose pid is no longer running is treated as stale (crash leftover) and skipped.
  - A non-default install is only found by the process lookup (every ~30 s while disconnected)
    until the install-dir setting lands in M2.

## Done when

- Tests above pass, lint is clean, `npm run build` works.
- Status shown in the UI flips correctly when the client is started and closed.
- TODO.md M1 boxes checked, CHANGELOG bumped to 0.2.0, this file cleared.
