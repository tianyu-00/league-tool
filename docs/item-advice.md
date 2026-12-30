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
scores and item names, each champion's profile (roles, melee or ranged, damage type, ratings 0-3
from the client's champion files), what the items on the board do, the model's previous
suggestions (so the list stays steady), and a catalog of buyable finished items (id, name, price,
what it gives and does in this patch) from the client's own item list, counts for the enemy team
(tanks, damage types, armor and magic resist items, lifesteal) and whether the player's team already
reduces healing. The player's champion's popular builds (read once per game: for Mayhem the site chosen in Settings (ARAM: Mayhem build), with OP.GG's
normal ARAM data if that site fails; OP.GG's for ARAM, URF and, by the player's role, Summoner's Rift; no other mode) are included. The model writes its read of the situation (`analysis`, kept in the debug log) before it picks. The prompt is roughly 10,000 tokens. No screenshots, no account or player names. The key is sent in a header, kept in the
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

The panel is shown in the overlay window at the right edge, only while the player holds a key, or
in the `press` mode between one press and the next (`Tab` by default, the scoreboard's key; a name like `Alt`, `Z`, `F3` or a combination like `Alt+I`
can be set). With the setting "Show at game start" the panel also appears on its own when a game starts (once there is advice) and stays until the key is used once. A global shortcut cannot see a key being released and would take Tab from the game, so
`src/main/overlay/key-watcher.js` runs a small hidden PowerShell process that asks Windows
(`GetAsyncKeyState`) whether just the chosen keys are down, about 80 times a second, only while the advice
is working. No other key is read and nothing is recorded; the game keeps the key. It is a list of options with short
reasons, not an order, in line with Riot's game-integrity policy ("may highlight decisions that are
important"). Nothing here reads the game's memory or files, or acts in the game.

## Unverified

- (Checked 2026-12-29 on a real game with the default model `gemini-3.5-flash-lite`: the request
  shape works, answers take 1 to 2 s.)
- Other modes than Mayhem (Rift, Arena) should give the same `allgamedata` shape but were not
  recorded.
