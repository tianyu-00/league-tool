# Current plan: none

M4 (match history) is complete and released as 0.5.0. The next milestone is M5 in TODO.md; write
its plan here when starting it.

## Decision: names in the client's language

Champion, queue, item and spell names are shown as the client provides them (the client's
language, e.g. Chinese for `zh_CN`), so they match what the player sees in League. The app's own
labels stay English.

## Notes carried over

- Own region only: players on other regions cannot be looked up until their SGP hosts are verified.
- The region list is only confirmed for `EUW`; Chinese (Tencent) servers are out of scope.
- 429 responses from SGP were never seen.
- The cause of the occasional "Could not reach Riot's servers" error is unknown; requests are now
  retried once and the main process logs the cause code, so check the log when it happens again.
- Replays: the client keeps a deleted replay as watchable; the app works around it (see
  `docs/lcu.md`). Watching a replay and the download progress bar were not seen live.
- Optional: faster reconnect backoff (M1 saw 7–15 s).
