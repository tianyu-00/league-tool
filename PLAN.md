# Current plan

No active plan. The ARAM Mayhem milestone shipped in 0.6.0 (see CHANGELOG.md); its data sources
and findings are in `docs/stats-sources.md` and `docs/augment-recognition.md`.

Open items carried over:

- Packaging: `asarUnpack` for the text recogniser is set, but check the packaged app reads augments.
- Augment offers of 1 or 2 cards were never seen and are ignored.
- Starting the app mid-game has no champion, so the overlay shows nothing.
- Windowed (not borderless) games are not supported by the overlay.
- A normal-game mode for the Champion info page.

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
- Optional: faster reconnect backoff (M1 saw 7-15 s).
