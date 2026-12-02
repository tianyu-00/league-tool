# LCU reference

How the local League client API (LCU) behaves, as verified against a live Windows client
(EUW, 2026-12-02). Re-check after major client updates. Code lives in `src/main/lcu/`.

## Credentials

- Lockfile: `<install dir>\lockfile`, default install dir `C:\Riot Games\League of Legends`.
  Format `LeagueClient:<pid>:<port>:<password>:https`, no trailing newline. It can be read while
  the client holds it.
- The pid in the lockfile is the `LeagueClient.exe` process. A lockfile whose pid is no longer
  running is a leftover from a crash and is skipped.
- `C:\ProgramData\Riot Games\Metadata\league_of_legends.live\league_of_legends.live.lockfile`
  exists but is empty; ignore it.
- Fallback: the `LeagueClientUx.exe` command line has `--app-port`, `--remoting-auth-token`,
  `--install-directory`, `--app-pid` and `--region`. Each argument is quoted whole
  (`"--install-directory=C:\Riot Games\League of Legends"`). Reading it via PowerShell CIM takes
  ~0.5 s, so it is only used as a fallback.
- The command line also carries Riot Client tokens. **Never log it.**
- `--remoting-auth-token` differs from the lockfile password, but the LCU accepts both.

## REST

- `https://127.0.0.1:<port>`, basic auth `riot:<password>`.
- The certificate chains to a Riot root CA (`SELF_SIGNED_CERT_IN_CHAIN`). Verification is relaxed on
  the LCU agent only. Pinning that root CA would be a possible hardening.
- Errors come back as `{ errorCode, httpStatus, message }`, e.g. 404 `Invalid URI format`.
- `/riotclient/region-locale` returns `{ region: 'EUW', webRegion: 'euw', locale, webLanguage }`.

## Websocket

- `wss://127.0.0.1:<port>`, subprotocol `wamp`, same basic auth.
- First message is a welcome frame `[0, sessionId, 1, server]`.
- Subscribe with `[5, "OnJsonApiEvent"]`. Events arrive as text frames
  `[8, "OnJsonApiEvent", { uri, eventType, data }]`, `eventType` is `Create`/`Update`/`Delete`, and
  `Delete` carries `data: null`.
- Volume is high: ~150 distinct URIs within a few minutes of creating and leaving a lobby, mostly
  client config, settings and chat. Filter by URI prefix.
- Useful events: `/lol-gameflow/v1/gameflow-phase` (string, e.g. `Lobby`/`None`),
  `/lol-gameflow/v1/session`, `/lol-lobby/v2/lobby`, `/lol-summoner/v1/current-summoner/...`,
  `/lol-league-session/v1/league-session-token` (likely relevant to SGP auth).

## Client restart

- The lockfile is removed on exit and rewritten on launch with a new port and password.
- The new lockfile appears several seconds before the LCU accepts connections, so the first
  connects are refused. The connection retries with backoff (1, 2, 4, 8 s …) and stays
  `connecting` meanwhile. Observed: connected 7–15 s after the lockfile appeared.
- A non-default install is only found through the process lookup (about every 30 s while
  disconnected) until the install-dir setting exists.
