# Item advice (experimental)

In a game, the app asks Google's Gemini model which items to consider and shows up to three in the
overlay. It is off by default and needs the player's own API key (Settings → AI item advice).

## Data it uses

The game's own Live Client Data API (`https://127.0.0.1:2999/liveclientdata/allgamedata`), which
only answers during a game. Checked on a real Mayhem game (2026-12-29): every player's champion,
level, scores and current items (`itemID`, `displayName`, `price`, `slot`) are there, the player's own
gold and stats are in `activePlayer`. There is no enemy gold and no purchase event (the app compares
item lists instead). It is all information the Tab scoreboard shows; nothing hidden.

`src/main/live/snapshot.js` reads it into a small shape (zod at the boundary).

## What is sent

Text only: game mode and time, the player's gold, items and stats, each player's champion, level,
scores and item names, and a catalog of buyable finished items (id, name, price) from the client's
own item list. No screenshots, no account or player names. The key is sent in a header, kept in the
settings file, redacted from the debug log (a test covers the key and a bare `AIza…` string).

## When it asks

`item-advice-service.js` polls the game every 3 s (a local request, no cost) and fingerprints the
items. It asks the model:

- 6 s after the items last changed (a burst of purchases counts once), at least 30 s apart;
- never twice for the same picture: a picture that was already asked about (or one that is the
  same after buying and selling back) is not sent again, and there is no timer refresh. A question
  that got no answer is asked again;
- at most 40 times a game; after a refused key it stops until the settings change; after a rate
  limit it waits a minute.

The model answers with JSON (`summary`, `items: [{ id, reason }]`). Every id is checked against the
catalog; unknown, repeated and already owned items are dropped, so the model cannot invent an item.

## Display and rules

The panel is shown in the overlay window at the right edge. A global hotkey (default Alt+I) hides
and shows it; it is registered only while the advice is working. It is a list of options with short
reasons, not an order, in line with Riot's game-integrity policy ("may highlight decisions that are
important"). Nothing here reads the game's memory or files, or acts in the game.

## Unverified

- The Gemini request shape (`responseSchema`, the default model alias `gemini-flash-lite-latest`) is
  written from its documentation and not yet run against the real API.
- Other modes than Mayhem (Rift, Arena) should give the same `allgamedata` shape but were not
  recorded.
