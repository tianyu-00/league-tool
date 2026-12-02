# Current plan: M1 — LCU connection

Goal: the main process can find a running League client, authenticate against the LCU, receive
websocket events, and recover when the client restarts. No UI beyond a status value yet.

## Steps

1. `src/main/lcu/lockfile.js`: locate the lockfile and parse `name:pid:port:password:protocol`.
   - Find the install dir: default `C:\Riot Games\League of Legends\lockfile`, with a configurable
     override. Fall back to reading the `LeagueClientUx` process command line
     (`--app-port`, `--remoting-auth-token`) if the lockfile is missing.
   - Test: parsing (valid, malformed, trailing newline).
2. `src/main/lcu/client.js`: REST client over `https://127.0.0.1:{port}` with basic auth
   (`riot:{password}`), JSON in/out, TLS verification relaxed for this local host only.
   Typed errors for "not connected" and non-2xx.
3. `src/main/lcu/socket.js`: `wss://127.0.0.1:{port}` with the same auth, subscribe to
   `OnJsonApiEvent`, parse frames `[8, "OnJsonApiEvent", {uri, eventType, data}]` into events.
   - Test: event frame parsing, including malformed frames being ignored.
4. `src/main/lcu/connection.js`: state machine `disconnected -> connecting -> connected`;
   poll for the lockfile while disconnected, detect socket close, reconnect with backoff.
   - Test: reconnect behaviour with a fake lockfile source and fake socket (inject dependencies).
5. `src/main/services/connection-service.js`: wraps the connection, emits status changes.
6. IPC: `lcu:status` invoke + `lcu:status-changed` push event (add to `src/shared/ipc-channels.js`);
   expose `getConnectionStatus` / `onConnectionStatusChange` in preload; render the status in
   `App.jsx` as a plain text indicator.

## Notes

- Linux dev box cannot run the client: develop against a fake lockfile and a local mock server.
- Verify lockfile/process-arg details against a real Windows client before closing the milestone.

## Done when

- Tests above pass, lint is clean, `npm run build` works.
- Status shown in the UI flips correctly when the client is started and closed.
- TODO.md M1 boxes checked, CHANGELOG bumped to 0.2.0, this file cleared.
