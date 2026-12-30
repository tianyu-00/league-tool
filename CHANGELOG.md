# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/) (fix = patch, feature = minor, breaking = major).

## [0.41.1] - 2026-12-30

### Fixed

- Item advice no longer suggests items that are not sold in the game mode (Guardian Angel in ARAM: Mayhem, for example): the list of items is checked against which maps each item is sold on (Riot’s public Data Dragon).
- Item advice leads with starters and components you can afford (with the finished item each builds into) on your first purchase, then suggests finished items even if you cannot afford them yet.
- Item advice waits (a few seconds) for your champion’s details when the client has not loaded them yet; asked too early, the model could mistake your role (a support got fighter items at the start of a game).

## [0.41.0] - 2026-12-30

### Added

- Item advice: a "Show at game start" setting (off by default) shows the advice on its own when a game starts, until you use the show key once.

## [0.40.0] - 2026-12-30

### Changed

- Settings is split into tabs along the top (General, Lobby automation, Champion select, ARAM: Mayhem, AI item advice, About), with the options grouped under small headings. The page remembers the tab while the app is open.
- The Automations menu in the title bar has a switch for AI item advice, under "In the game".

### Added

- Item advice (experimental, off by default): in a game, asks Google's Gemini model (your own API
  key) which items to consider, from your gold, items and stats and what everyone owns (the Live
  Client Data API, what the Tab scoreboard shows). Shows up to three with a short reason at the
  right of the screen, only while you hold Tab (or another key you choose, e.g. Alt+I), or with
  one press to show and another to hide, as you choose. Asks when items change (30 seconds
  apart at least, never twice for the same picture), at most 40 times a game. Only champion and item names and numbers are sent.
  Settings has a Test connection button for the key and model. The model gets what each item does
  in the current patch, how each champion plays (damage type, roles, ratings), and its last
  suggestions and what changed since (purchases, kills, gold), so it goes by this patch's items
  and re-judges the list as the game moves. It first states what the enemy team and the game call
  for (healing, tanks, one damage type, crowd control, burst) and then picks items that counter
  it. For that it gets counts for the enemy team (tanks, damage types, armor and magic resist
  items, lifesteal), tags on each item (armor pen, magic pen, tenacity, reduces healing, …) and
  whether your team already has an item that reduces healing. It rates the enemy's healing
  (none, some, heavy) and, when it is some or heavy and your team has no such item, names the
  one that suits your champion, which then always makes the list. The model's own short read of the game (what the enemy
  team calls for and why) is shown under the items. The model
  writes its reasons and that message in the language of your League client, and the panel's own
  words (title, gold) are translated for Chinese, Japanese and Korean. It also gets the popular builds for your champion (for Mayhem from the site chosen for builds, OP.GG's
  for other modes) (core builds, boots, late
  picks, with how often they are played and won), so it knows what your champion usually buys.
  Picks are ranked by how well they fit your
  own champion and its role, and an off-role item only comes up when the game clearly calls for it.
- ARAM: Mayhem build source: the build (items and skill order) has its own source setting, apart
  from the augments, tiers and combos, so you can take arammayhem.com's build with OP.GG's augments
  (or the other way round). It is used on Champion info, for the item set import and for the AI
  item advice. Summoner spells always come from OP.GG (arammayhem.com has none). A settings file
  from before takes the old single choice for both.

## [0.39.1] - 2026-12-28

### Fixed

- Post-game: a player's name in the Players table now opens their history, like in the match
  history and the current match.

## [0.39.0] - 2026-12-25

### Added

- Arena overlay: the prismatic item choices are read too, each with its pick rate among the
  champion's prismatic items, plus their win rate and average place (OP.GG).

### Fixed

- Arena: augments that Mayhem shares (e.g. 负重爆气, 残忍) were left out of the names the overlay
  reads against, so those cards never matched. Arena now reads against every augment name.

## [0.38.1] - 2026-12-25

### Fixed

- Arena 3x6 (queue 1750, the current Arena) is now recognised, so the Arena overlay, build import
  and Champion info follow it. The first Arena release only knew the older queues 1700 and 1710,
  which the client no longer uses, so none of it ran in a real Arena game.

- The augment overlay reads Arena's cards: Arena draws them 473 px apart (not 490) and puts the name
  higher, with a tag box right under it, so the name strip used for Mayhem read garbage there
  (checked on a real Arena screenshot: Mayhem's strip read nothing, Arena's reads every name).

### Changed

- The debug log now says which queue a game was taken for and whether the augment overlay is
  watching it (and how many augment names it loaded), and what the text recogniser read on each augment card,
  so a game where the overlay does not appear can be explained.

## [0.38.0] - 2026-12-22

### Added

- Settings > "Add arammayhem.com combos" (off by default): with OP.GG as the ARAM: Mayhem data, also
  show arammayhem.com's combos and their comments on Champion info and in the overlay. The data
  source stays OP.GG for everything else.
- The augment overlay shows the site's comment on each combo under its augments (arammayhem.com
  source; two lines at most), not just the names.

### Fixed

- Champion info shows your champion when you open it after a champion select or game, even if you
  never opened the page before that pick (it now starts following when the champion select starts).

## [0.37.0] - 2026-12-22

### Added

- Arena: a new Arena mode on Champion info (OP.GG data) with the champion's placements (average
  place, 1st place, win, pick and ban rate), its augments by rarity and pick rate, the teammates
  that play well with it, and its build (boots, core builds, prismatic items, skill order).
- Arena item set: "Import as item set" and the automatic import work in Arena champion selects,
  with the prismatic items as their own block on Arena's map. No summoner spells or runes are set in
  Arena (it has none).
- Augment overlay in Arena: the same box over each offered augment, with its pick rate for your
  champion (OP.GG has no augment tiers for Arena). Not yet seen in a real Arena game.

## [0.36.0] - 2026-12-15

### Added

- In-app update: when a newer version exists, Settings > Updates has an "Install" button that
  downloads it and then "Restart to update" installs it and starts the new version. Nothing is
  downloaded until you click. The portable version still links to the download page.

## [0.35.0] - 2026-12-09

### Fixed

- Champion info keeps its champion, mode and role when you go to another page and come back.
- Augment recognition reads an unread card again at once, larger, on the same picture, instead
  of waiting for the next one, so all four names show sooner. It also takes no screen pictures
  while the app's window is the one in use, and takes the full-size safety-net picture every 20
  seconds instead of every 5 (screen grabs hold up the main process, which made the whole window
  stutter every few seconds during a game).
- The champion select chat note now waits for the chat room, so an import that finishes a moment
  before the room exists still gets its line.
- Overlay with arammayhem.com: an augment its champion page does not rank (the pages list the best
  six of each rarity) shows the augment's overall tier and pick rate, with "Overall" in place of the
  champion's name.

### Added

- Champion info (arammayhem.com source): the combos players submitted on the site, under the
  curated ones, with their title, description and upvotes, most upvoted first (the first six, the
  rest behind "Show all"). They are not in the in-game overlay.
- Champion info: with arammayhem.com as the data source, "Import item set" is back and builds the
  set from that site's starting, core, boot and last items. The automatic item set import in ARAM:
  Mayhem champion select follows the same source.
- Settings: "ARAM: Mayhem data" picks OP.GG or arammayhem.com for the Champion info page, the
  augment overlay and the item set import in one place (the switch on the Champion info page sets the
  same choice).

## [0.34.1] - 2026-12-09

### Fixed

- Champion info no longer goes blank when you open it: the page read its tier list before the
  settings had loaded and failed. The augment hint also names the tier letters when arammayhem.com
  is the source.

## [0.34.0] - 2026-12-09

### Added

- Champion info (ARAM: Mayhem) can take its data from OP.GG or from arammayhem.com: a Data from
  switch picks one, and only that site's data is shown. With arammayhem.com you get its augment
  ranking by rarity (its tier letters and pick rates), its combos with the site's note and rating
  on each, and its build (skill order, starting items, boots, core and other items). OP.GG keeps
  the summoner spells, runes and item set import, which the other site does not have. The in-game
  overlay follows the same choice. The arammayhem.com data is read from the champion's page on
  the site when you open it, not from its open dataset; the page is cached for a few hours.

### Changed

- With OP.GG chosen, the combo list (arammayhem.com's) is no longer shown on Champion info.
- The tests run in threads (`pool: 'threads'` in `vitest.config.js`): the default worker processes
  failed to start when all the files ran together.

## [0.33.0] - 2026-12-09

### Added

- Debug mode: a Load sample game button on the Log page fills Champion info, Current match and
  Post-game with your last finished game from the client's history, so those pages can be tried
  without playing. Read-only; the next real champion select replaces it.

## [0.32.0] - 2026-12-08

### Changed

- The Post-game players section draws your team's bars blue and the enemy team's red, whichever
  side you were on; you are marked with a gold ring. The team names say which side they were on
  (blue or red).
- The Post-game page no longer has the stat tiles and the Build panel; the Players table has the
  same numbers and builds for everyone.
- The Post-game Players section has a Full stats view: every player side by side, with the rows of
  the match history detail (combat, damage, vision, gold and objectives) and then "More" sections
  with every other number the client gives. Sections can be folded; the "More" ones start folded.
- The Post-game stats table shows each player's summoner spells.
- Post-game, Rewards and Log use the same page width and margin as Home, Champion info and
  Settings.

## [0.31.0] - 2026-12-08

### Added

- The Post-game page has a Players section with all ten players of the game, switched between
  Stats and Graphs. Stats is a table of KDA, damage, damage taken, healing, gold, CS, items and (in
  ARAM: Mayhem) augments, your team above the enemy team. Graphs shows one stat at a time as a bar
  per player, like the League end-of-game graphs: damage, damage taken, healing, gold, CS, kills,
  deaths, assists and vision score.

## [0.30.1] - 2026-12-08

### Changed

- The Current match page follows a match in steps: the champion select fills it, and when the game
  starts the players are identified from the game's own list, again every few seconds until all
  are named or the list stops changing. After that it stays as it is until the next champion
  select; the end of the game, a reconnect or a restart of the client no longer touch it. A game
  the app joins halfway is identified the same way, from nothing.

### Fixed

- The Current match page no longer changes when the game ends: the finished game's list used to
  replace it (in another order, and without the other team's names the game had given), so the cards
  jumped and everyone's ranks loaded again. The finished game now belongs to the Post-game page; it
  only fills the Current match page when the app saw no match before it.
- The Current match page showed 4 players per team in a game of 5: the client's game session
  sometimes leaves one player of each team off. A teammate from the champion select is kept, and
  the other team's missing player is added when the game's own player list says which team they are
  on.
- The other team's names disappeared at the end of a game: the client goes through "Reconnect" as
  the game ends, the page read the game session again, which names nobody, and the game no longer
  answered with its own list. Players the game had named now stay named.
- The debug log now explains how the Current match page names the other team (what the game's list
  held, who could not be matched or looked up), to find why they stay hidden in some games.

## [0.30.0] - 2026-12-07

### Added

- An app icon: a little cat-eared spirit with a gold gem, for the window, the taskbar and the
  installer. Its source is `resources/icon.svg`; `scripts/make-icons.cjs` makes the files.

### Changed

- The Settings page saves each change as you make it (a typed number once it is valid), with "Saved"
  shown at the top, so there is no Save button to scroll down to.
- The on/off boxes are now capsule switches, in the title bar panel, Settings and the Log page.
- The notes in the title bar panel switch instantly from one row to the next, with no lag when
  the pointer moves quickly between them.
- A switch now flips the moment it is clicked, instead of after the app has saved it (it flips
  back if the save is refused).

### Fixed

- The Current match page kept the other team's names only until the game ended: the finished
  game's list replaced them with players the client hides. A player the game had named stays named
  (when the champion tells them apart).
- A settings switch that would not turn back during a Mayhem game: after each change the app resized
  the native title bar buttons of every window, including the augment overlay, which has none, so
  the save was reported as failed (and the switch stayed put) although the file was written. Only the
  app's own windows are resized now, and a failing listener can no longer fail a save. A save that
  really fails now leaves the settings as they were, and the reason is printed in the console.
- The window stuttering when dragged during a Mayhem game with the augment overlay on: the overlay
  took a full screen picture every second and scanned it, all game. It now takes a small picture to
  look for the cards and a full one only when they are there (and every fifth second as a net),
  and none at all while the window is being dragged or resized.
- The augment overlay showing nothing when the app was started or restarted during a game: it only
  learned your champion in champion select. It now also asks the game who plays which champion.
- The augment overlay now looks again every 0.3 seconds while cards are on screen (it was every
  second), so a reroll shows sooner and the overlay hides sooner after a pick.
- Debug mode records what the augment overlay sees and why it shows or not.

## [0.29.0] - 2026-12-05

### Added

- Debug mode (Settings > General, or the switch on the Log page) and a Log page. While it is on, the
  app records what it sends to and receives from the League client (every request with its body and
  answer, and every event the client pushes), the calls to GitHub, OP.GG and Riot's servers, what
  the page asked the app for, and why each automation did or did not act (accepting the match, the
  honor vote, going back to the lobby, starting the queue, the champion select imports, the update
  check). The Log page shows it as it happens, with filters by source and level, a search, Pause,
  Copy, Clear and Open folder; a "Debug" marker shows in the title bar while it records. The
  entries are also written to `%APPDATA%\League Tool\logs\debug.log` (rotating, 5 files of 5 MB).
  Off by default, and while it is off nothing is recorded or written.
- Credentials are hidden before anything is kept: values under keys like token, password and jwt,
  strings that look like a token (a JWT, `Bearer ...`) wherever they are, and the data of addresses
  that serve credentials. The log does hold names and ids. What it records and what it hides:
  `docs/debug-log.md`.

## [0.28.2] - 2026-12-05

### Changed

- The update check's answer in Settings > About is in the same text size as the description above it.

## [0.28.1] - 2026-12-05

### Changed

- The update check in Settings > About is less cramped: its answer ("Up to date.", "Version X is
  available.") and the last checked time are on the wide left side under the description, and the
  Download button sits next to Check for updates on the right.

## [0.28.0] - 2026-12-05

### Added

- A release workflow (`.github/workflows/release.yml`): pushing to the `publish` branch builds the
  Windows installer and the portable zip and publishes a GitHub release for the version in
  `package.json`, with that version's CHANGELOG entry as its text. Pushing to `main` releases
  nothing. It stops if the version is already released, if `package.json` and `VERSION` differ, if
  lint or the tests fail, or if the CHANGELOG has no entry for the version. See `docs/releases.md`.

### Changed

- The installer is named `League-Tool-Setup-<version>.exe` (no spaces).

## [0.27.1] - 2026-12-05

### Changed

- The update check in Settings > About says "Up to date", with "Last checked" and the time on a line
  below, instead of a long sentence.

## [0.27.0] - 2026-12-05

### Added

- Update check. A few seconds after the app starts (Settings > General > "Check for updates on
  startup", on by default) and from a "Check for updates" button in Settings > About, the app reads
  the latest GitHub release of its repository and compares its version. A newer one shows "Version
  X is available" with a Download link to the release page, and a dot on Settings in the sidebar.
  It only tells you: nothing is downloaded or installed. Only the app name is sent to GitHub.
  Without a published release (or with a private repository) it says that no release was found.
  How to publish a release: `docs/releases.md`.

## [0.26.1] - 2026-12-05

### Fixed

- In the Automations panel, a row's description no longer stays open after you click its switch
  and move away. It shows while you point at the row or reach it with the keyboard.

## [0.26.0] - 2026-12-05

### Changed

- The title bar Automations panel is about half as tall: each automation is a single line with its
  switch, and what it does shows when you point at it. They are grouped by when they act (Match
  found, Champion select, In the game, After the game), in the order a match goes, so all of them
  fit and the "More options in Settings" link is always in view.

## [0.25.1] - 2026-12-05

### Changed

- The interface size now defaults to 100% (Normal), it was 115%. A size you chose yourself is kept.

## [0.25.0] - 2026-12-05

### Removed

- The app no longer tries to bring its window in front of the League client or the game when a page
  opens by itself (a match starting, a game ending). The pages still open by themselves; the
  window stays where it is. Windows does not let a background app take the front from a borderless
  game, and the attempts did not work in practice.

## [0.24.1] - 2026-12-05

### Fixed

- The window did not stay in front of the game when the match started: it came forward at the first
  moment of the loading screen, and the game's own window opened on top of it two seconds later.
  The window is now brought forward again at 1.5, 3 and 5 seconds. (Recorded with a window-order
  recorder: the app was first, then the game window covered it.) The bring-to-front requests are
  logged, to find out why it did not come forward when a game ended.

## [0.24.0] - 2026-12-05

### Added

- A setting for "often together" (Settings > General): how many of their last 20 games two players
  must have shared a team in before the Current match page marks them as playing together. You
  choose 2 to 10; the default is now 3 (it was fixed at 2).

## [0.23.0] - 2026-12-05

### Added

- At the start of an ARAM or ARAM: Mayhem champion select, the panel shows the champions the client
  offers (2 or 3) with a Pick button each, as "Choose your champion", and turns into the Bench
  once you have chosen. The client does not list the offer in the session, so the app reads it from
  its own choice list. The owner reported the pick worked as expected in a game.

## [0.22.0] - 2026-12-05

### Added

- A Bench panel on the Current match page for ARAM and ARAM: Mayhem champion selects: your champion
  and the champions on the bench, each with a Swap button (Mayhem also shows each champion's tier
  from the Mayhem tier list). Nothing swaps by itself. The swap call is not yet seen working in a
  real champion select.

## [0.21.0] - 2026-12-04

### Added

- "Start the next match" (off by default; Settings > Automation and the title bar panel): after a
  game, once you are back in the lobby, it starts the queue for you. It only acts in the lobby that
  follows a game (never in a lobby you opened yourself), only when you may start and the client
  says the queue can start, once per lobby, after a delay (0 to 30 seconds). There is no limit on
  games in a row. The queue call is not yet seen working on a real queue.

## [0.20.4] - 2026-12-04

### Fixed

- The Rewards list updates after a claim: the client answers before its own lists catch up, so the
  page read the old list and still showed what was just claimed (and Claim all then tried it again).
  The app now waits, for up to 4 seconds, until the client no longer lists what was claimed.
  Claiming works on the real client for rewards (one, and all) and for the event hub.

## [0.20.3] - 2026-12-04

### Changed

- The notice on the Rewards page is back to its short form: event rewards can be the same ones
  listed under Rewards, and claiming one clears both.

## [0.20.2] - 2026-12-04

### Changed

- The notice on the Rewards page says that the Event hub claims everything at once and that the same
  rewards can be claimed one by one from the Rewards rows.

## [0.20.1] - 2026-12-04

### Changed

- The Event hub row on the Rewards page shows what is waiting (for example three 750 Blue Essence),
  read from the event's reward track and bonus items, not only a count.

## [0.20.0] - 2026-12-04

### Added

- A Rewards page: everything the League client holds for you to claim in one list (rewards to pick,
  finished missions, event rewards), with filters for Rewards, Missions and Event hub, a Claim
  button on each row and Claim all. A reward that offers a choice lets you pick; nothing is claimed
  unless you press Claim. The claim calls are not yet seen working from the app, and missions
  could not be tried (none were waiting).

## [0.19.2] - 2026-12-04

### Changed

- The delays can have decimals (for example 0.5 or 1.25 seconds; rounded to 0.01).

## [0.19.1] - 2026-12-04

### Changed

- The three delays (accept the match, honor, back to the lobby) are typed in as a number of seconds
  instead of picked from a list. The longest are 8, 35 and 30 seconds. The honor delay now goes up to
  35 (it was 10).

## [0.19.0] - 2026-12-04

### Added

- A delay for honoring (Settings > Automation, under Honor a teammate): no delay, or 1 to 10 seconds
  after the honor vote appears. Back to the lobby still waits for the honors.

## [0.18.2] - 2026-12-04

### Fixed

- Honor a teammate gives every vote the client offers (2 in the first real game), each to a different
  teammate, instead of only one.
- Back to the lobby also works from the "Game ending" phase: in the first real game the client went
  from there straight to the lobby and never showed the post-game phase, so it never ran.

## [0.18.1] - 2026-12-04

### Fixed

- Back to the lobby waits for the honor vote to be given first (the app looks for the vote for at
  most 10 seconds).

## [0.18.0] - 2026-12-04

### Added

- Two after-game automations (off by default, in Settings > Automation and the title bar panel):
  "Honor a teammate" (a random teammate who is not a bot, with the honor you choose: Heart, Cool or
  Shot caller) and "Back to the lobby" (the Play again button, after a delay of 0 to 30 seconds on
  the post-game screen). They act on the client's own screens after the game; nothing happens in
  the game and no queue is started.

## [0.17.0] - 2026-12-04

### Added

- A delay for accepting the match (Settings > Automation, under Accept the match): no delay, or 1 to
  8 seconds after the match is found. You can still accept it yourself in the meantime.

## [0.16.2] - 2026-12-04

### Changed

- Settings: an option under an automation (Flash key, Varied item set blocks) is greyed out and
  locked while the automation above it is off.

## [0.16.1] - 2026-12-04

### Changed

- Settings: every automation is in one "Automation" group (accept the match, summoner spells, item
  set, runes, augment overlay, with the options that belong to them: varied item set blocks, chat
  note, Flash key) instead of being spread over three groups. The switches are still in the title
  bar's Automations panel too; the two always agree.
  Options that belong to one automation are sub-settings under it, indented with an arrow: the
  Flash key under the summoner spells, the varied item set blocks under the item set.
- The descriptions of the settings and of the Automations panel are rewritten: short, plain and the
  same in both places, without development notes. The switches are named after what they do ("Accept
  the match", "Set summoner spells", "Import the item set", "Set the runes").

## [0.16.0] - 2026-12-04

### Changed

- Champion info is no longer ARAM: Mayhem only. It follows your champion in any champion select
  that has builds (Summoner's Rift, ARAM, URF as well as Mayhem), and it has a game mode switch
  (ARAM: Mayhem, ARAM, Summoner's Rift, URF) that follows the champion select's mode too. ARAM:
  Mayhem is as before (augments, combos, ARAM's build). The other modes show that mode's build
  (summoner spells the mode has, items, skill order) and a new Runes panel with the most played
  rune pages. Summoner's Rift has a role switch (Top, Jungle, Mid, Bottom, Support) that follows
  your role in the champion select, else the champion's most played role.
- In a champion select of the mode shown, the spell pairs and the rune pages have a Use button
  (runes go into the app's own rune page), and Import as item set makes the set for that mode and
  its map. The champion picker no longer lists the duplicate entries of Mayhem's "classic" queue.

## [0.15.3] - 2026-12-04

### Changed

- The chat note is a `celebration` message again (`system` did not show either). In the custom
  game it was tried in, the champion select chat said "Connecting...", so the room had probably not
  connected; it is to be tried in a real queue.

## [0.15.1] - 2026-12-04

### Changed

- The chat note (Settings > Champion select) now covers all three imports, in one message: after
  the champion select imports for a pick it sends a single "celebration" line saying what was set
  up, `[League Tool] Ashe - Summoner Spells ✔, Runes ✔, Item Set ✔` (only what worked, always in that
  order; nothing if nothing did; again after a swap). The Use button for spells and the Import as
  item set button still send a line of their own, in the same style, and the runes send theirs
  only when set alone.

## [0.15.0] - 2026-12-04

### Added

- The champion select automations are no longer for ARAM: Mayhem only. Setting the summoner
  spells, importing the build as an item set and the new "Set the runes automatically" now work in
  every queue OP.GG has data for: Summoner's Rift (normal draft and blind, ranked solo/duo and
  flex, quickplay, clash, custom), ARAM, URF and ARAM: Mayhem (which uses normal ARAM's data and has
  no runes). On Summoner's Rift the build is for your role (the champion's most played role when the
  client gives none) and is done again if your role changes; the spells are the ones that mode has
  (Exhaust and Smite on the Rift); the item set shows on the right map. Other queues (Arena, TFT)
  get nothing.
- Runes: puts the champion's most played rune page in the client and makes it the current one. It
  writes a page named after the app; the first time, with no free rune page, it takes your last
  page, and after that keeps using that one.
- The Automations panel in the title bar has a switch for the runes too, and its notes no longer
  say ARAM: Mayhem. Settings has a "Champion select" group for these (the augment overlay moved to
  its own "ARAM Mayhem" group).

### Fixed

- The augment overlay's description in Settings showed a backslash before each apostrophe.

## [0.14.1] - 2026-12-04

### Changed

- The Automations panel in the title bar also has the augment overlay (the screen reading of the
  augment choice), the same switch as in Settings.

## [0.14.0] - 2026-12-04

### Added

- An Automations button in the title bar (a small robot, left of the window buttons): a panel of
  switches for accepting the match, importing the item set and setting the summoner spells, so one
  can be turned on or off without going to Settings. The button shows how many are on, Escape or a
  click elsewhere closes the panel, and "More options in Settings" opens Settings. The switches are
  the same settings as in Settings, so the two always agree.

## [0.13.0] - 2026-12-04

### Added

- Automation: "Accept the match automatically" (Settings > Automation, off by default). When a match
  is found it clicks Accept for you, once per match, and only if you have not answered the check
  yourself. It never declines, queues or does anything in the game.

## [0.12.10] - 2026-12-03

### Changed

- The Match history page is now called **Home** (sidebar and page title, with a house icon). It is
  the same page: your games, rank and overview, with player tabs.

## [0.12.9] - 2026-12-03

### Changed

- "Open the current match page by itself": the page still opens when a champion select starts, but
  the app window is now brought in front only when the match itself starts (the game loads), not
  while you are picking a champion. A reconnect into a running game, or opening the app during one,
  does not pull it forward.

## [0.12.8] - 2026-12-03

### Changed

- "Open the post-game summary by itself" and "Open the current match page by itself" now also bring
  the app window in front (restoring it if it is minimised) when they open their page, so you see
  it over the League client or a borderless game. With the setting off, nothing moves.

## [0.12.7] - 2026-12-03

### Changed

- Every scroll bar in the app (the pages, the champion list, the games lists in the cards) is now
  one slim, rounded bar that floats in a narrow gutter and lightens when you point at it.

## [0.12.6] - 2026-12-03

### Changed

- Current match: each card shows the player's last 2 games in detail instead of 3, and the list
  scrolls (inside the card) through their last 10 games. The cards are shorter, so the page
  has room to spare on a maximised window.

## [0.12.5] - 2026-12-03

### Changed

- Current match: the page stops growing at 120 rem wide (about 1900 px at the default interface
  size) and is centred, so the cards are no longer huge on a very wide window. On a card wide
  enough for it, a game's items and its augments or runes share one row, which brings the page
  back to fitting a maximised 1440 p window without a scroll bar (the extra row had pushed it
  over); on a narrow card they stay on two rows so all the cards in a row are still the same height.

## [0.12.4] - 2026-12-03

### Changed

- Current match: the colour of a group of players who often play together (the card's coloured
  border and its note) now varies from match to match, from five colours (periwinkle, purple, teal,
  gold, bronze), instead of always starting with the same one. It is worked out from who is on the
  team, so it stays the same while you look at a match, and two groups in one team never share a
  colour.

## [0.12.3] - 2026-12-03

### Changed

- Current match no longer loads everyone's games again 20 and 60 seconds after a game ends. The
  cards show what was loaded when they first appeared; the Refresh button loads them again.

## [0.12.2] - 2026-12-03

### Changed

- Current match: the "Often together A" note now says who each player is linked to and how often
  ("Often with you ×4, Slurpie ×2"), instead of a group letter. Players linked through someone
  else (X with you, Y with you, but never X with Y) each show only their own links. The coloured
  strip on the card still marks the group.

## [0.12.1] - 2026-12-03

### Changed

- Current match: the player cards use the whole width of the window (5 across when they fit, fewer
  on a narrower one) instead of stopping at a fixed width, and the "Often together" note sits at
  the bottom of the card, under the last 3 games. The cards in a row are now the same height, with
  their sections lined up.

## [0.12.0] - 2026-12-03

### Changed

- The Champ select page is now **Current match**: the ten players stay on it from the champion
  select through the game and after it, until the next champion select starts (in memory only; an
  app restart clears it). Once the game has ended the other team is listed too, as the client names
  them in the finished game, and their cards fill in. Cards are laid out as in the sketch: your
  team on top, the other team below, 5 per row when there is room and fewer on a narrower window.
  Each player the client names has their Solo and Flex rank, an overview of their last 20 games
  (record, KDA, most played champions, record in this mode) and their last 3 games in detail
  (champion, result, KDA, summoner spells, items, augments or runes). A Refresh button loads
  everyone again, and the page asks again 20 and 60 seconds after a game, when the new game is not
  in everyone's history yet. During the game your team keeps the names the champion select gave.
  The other team shows by champion, and as soon as the game itself shows their names (a few
  seconds into the loading screen, from the game's own Live Client Data list) their cards fill in
  too. A player who hides their name (streamer mode) stays unnamed; the list from champion select
  never names the other team, and nothing is looked up for them before the game shows them.

## [0.11.0] - 2026-12-03

### Added

- A Refresh button on the Match history page, beside Search: loads the shown player's newest games
  and their rank again, skipping the cache, and puts new games at the top ("2 new games" or
  "Up to date" appears for a few seconds).

## [0.10.3] - 2026-12-03

### Fixed

- Your match history did not update when a game ended: it loaded once and then showed the
  cached page (kept for a minute) until you reopened it. When the client leaves a game, your own
  history now asks again, skipping the cache, a few times over about a minute and a half (the new
  game can take a while to be listed), and puts the new game at the top without moving the rest.

## [0.10.2] - 2026-12-03

### Fixed

- The post-game summary now works when the League client gets stuck before its post-game screen
  (it can stay in "pre end of game" and never give the game's numbers). After about 45 seconds
  of waiting, or when the client moves on without them, the summary is built from the client's
  match history record of the game instead (the same numbers, checked against a real game).

## [0.10.1] - 2026-12-03

### Fixed

- The post-game summary never loaded after a real game: the client only has the numbers once the
  post-game screen (EndOfGame) is reached, which comes after "waiting for stats" and can take a
  minute or more, and the app gave up after about 30 seconds and stayed on "failed". It now keeps
  asking for about three minutes and tries again at each new after-game phase.

## [0.10.0] - 2026-12-03

### Added

- Champ select page (sidebar: Champ select, with a dot during a champion select): both teams as
  the client lists them. Each player the client shows by name has their rank (solo, else flex),
  their record in this mode over their last 20 games, their last 3 games, and a note when players
  were on the same team in several of their recent games ("Often together"; the client does not say
  who queued together, so this is a guess from match history). Click a name to open their match
  history. Players the client hides (the other team) and bots are only marked as such; nothing is
  looked up for them. Opens by itself when a champion select starts; Settings > General turns that
  off.

## [0.9.0] - 2026-12-03

### Added

- Charts on the Post-game page ("Over time"): gold, CS, experience, level, kills, deaths or assists
  against the minutes of the game, one stat at a time, you against your team's and the enemy
  team's averages (a line is left out when there is nobody to average). Hover or use the arrow keys
  for the values at each minute; "Show as a table" has the same numbers. The data is the client's
  own game timeline (per-minute frames and kill events), which arrives a moment after the rest.
- Setting "Open the post-game summary by itself" (Settings > General, on by default): turn it off
  to keep the page from taking over when a game ends; the summary is still in the sidebar.

## [0.8.0] - 2026-12-03

### Added

- Post-game page (sidebar: Post-game): when a game ends while the app is running, it opens by
  itself with your result (victory, defeat or remake), champion, KDA and kill participation, CS
  per minute, gold, damage to champions and your share of the team's, damage taken, healing,
  items and summoner spells, and, in ARAM: Mayhem, the augments you took with OP.GG's tier and
  pick rate for your champion. The numbers are the League client's own end-of-game data; the last
  game stays on the page until the next one (not kept when the app restarts).

## [0.7.0] - 2026-12-03

### Added

- Chat note after an item set import (Settings > ARAM Mayhem, off by default): once the set is
  imported in a champion select, the app posts "Item set imported: League Tool - <champion>" to the
  champion select chat as a `celebration` message. Not yet checked whether anyone but you can see
  it (needs a lobby with another player), so test before relying on it. Nothing is sent outside a
  champion select, and a failure never fails the import.

## [0.6.1] - 2026-12-03

### Changed

- Augment recognition and the augment overlay are one setting (Settings > ARAM Mayhem > Augment
  overlay, off by default): recognition without the overlay did nothing visible.

## [0.6.0] - 2026-12-03

### Added

- ARAM Mayhem data layer (`src/main/stats`, no UI yet): OP.GG builds (normal ARAM at Emerald+),
  per-champion Mayhem augment tiers and Mayhem champion tiers, and arammayhem.com's curated combos
  matched to the client's augment and champion ids. Cached for 6 hours, rate limited, validated
  with zod; no augment win rates. The renderer reaches it through `window.api.getMayhemChampion`
  (tier, build, augments with rarity, the champion's combos; a part that fails to load does not
  hide the others) and `getMayhemTiers`.
- Summoner spells in an ARAM: Mayhem champion select: each spell pair on the Champion info page has
  a "Use" button, and a setting (Settings > ARAM Mayhem, off by default) sets the most played
  pair by itself for your champion, again after a swap. Only spells Mayhem allows are offered or
  sent (the build data is normal ARAM and can recommend Exhaust, which Mayhem does not have), and
  Flash goes on the key you choose (Settings > ARAM Mayhem > Flash key: D, F, or by default the
  key you already have it on).
- Item sets: an "Import as item set" button on the ARAM Mayhem build, and a setting (Settings >
  ARAM Mayhem, off by default) that imports it by itself in a Mayhem champion select. It adds one
  set named after the app ("League Tool - champion") for Howling Abyss and replaces it on the next
  import; your own item sets are left as they are. The set has a block for each of the top 3
  starting and core options (with their pick rate), then every boot and every last item by pick
  rate. "Varied item set blocks" (Settings, off by default) skips an option that is the same items as
  a block above it in another order, so 1-2-3 is followed by 1-2-4 rather than 3-2-1.
- The ARAM Mayhem champion picker is a search box: type part of a name in the client's language
  or the English name ("zil", "miss fort"), use the arrow keys and Enter or click to pick.
- Augment recognition (Settings > ARAM Mayhem, off by default): in an ARAM: Mayhem game the app
  looks at your main screen and reads which augments you are offered (the name
  line of each card, by text recognition, matched to the client's augment list, with rarity). Only
  during a Mayhem game; only the area of the cards is read, and nothing is stored or sent. The first use downloads the recogniser's
  language data (about 20 MB).
- The augment overlay no longer disappears when you hover a card (the game's description tooltip
  covers the cards).
- The augment overlay no longer blinks or shows a single box while the cards flip on a reroll, and
  reads names that end in a row of ！ (小蜜蜂！！！).
- Augment names are read from a tighter strip of the card, which reads every sample card including
  the ones that failed (急急小子, 闪现向前, 邦！) with the full language model.
- Augment recognition no longer shows the overlay when you press Tab (the scoreboard looks like
  augment cards), and no longer shows another augment's stats on a card it misread: a reading must
  also fit the width of the name on the card, else the card says it could not be read.
- In-game augment overlay (Settings > ARAM Mayhem, on by default but it needs augment recognition):
  while the augment choice is on screen, a gold box over each offered card shows the augment's
  OP.GG tier, pick rate and performance score for your champion (the cards that are in a combo
  glow), and a panel at the bottom left lists the combos those augments are part of, best first,
  with the augments on offer in gold and a "+N more" (red when a hidden one is a trap). It is
  click-through, never takes focus from the game, and shows nothing the rest of the time. It
  covers the main display and expects the game in borderless fullscreen. The player's champion
  comes from champion select.
- Champion info page (sidebar, first built for ARAM: Mayhem): pick a champion to see its augments by rarity (silver, gold,
  prismatic, with rarity borders, OP.GG's tier and pick rate; the top 8 of each, or all), its
  curated combos from arammayhem.com (with their tags and a link), and its build: summoner
  spells, starting, core, boots and last items, skill order; each group shows the top few with a
  "Show all" for every option OP.GG lists. The build is normal ARAM at Emerald+, because Mayhem
  has no build data. In a Mayhem champion select the page follows your champion,
  bench swaps included, and the sidebar item shows a dot.
- The app follows your champion select: whether you are in one, whether it is ARAM: Mayhem, and
  your champion as it changes (bench swaps, trades), via `window.api.getChampSelectState` and
  `onChampSelectChange`. It also copes with starting the app mid-champ-select and with dodges.

### Fixed

- The history sidebar could lose part of a scroll when the page resized at the same moment, and
  jump when switching player tabs; it now ignores resizes for scroll tracking and keeps its place
  across tab switches.
- The sidebar scroll code failed `npm run lint` (a React hooks rule), unnoticed since 0.5.0.

## [0.5.0] - 2026-12-03

### Changed

- A "scroll to top" button appears at the bottom right once a page is scrolled about a screen
  down.
- The match history sidebar stays in view while scrolling; when the window is too short for all
  of it, it moves along with the games until its end in the scroll direction is visible (bottom
  when scrolling down, top when scrolling up), then stays.
- Interface size setting (Settings > General): 90%, 100%, 115% or 130%, default 115%. The whole
  UI scales with it, and the native window buttons resize to match the title bar. The default
  window is now 1280×800.
- Match history page (sidebar): search a Riot ID (empty = yourself), the player's card with rank,
  and their games, loading the next page automatically when scrolled near the bottom. Each game
  shows result, queue, duration, time ago, champion and level, summoner spells, keystone or
  augments, KDA, CS and items; click a game to see both teams, and click a player there to open
  their history.
- Match history is now the start page and replaces Home. The player's own card shows the live
  game status and the rank as the client pushes it; the sidebar's Match history item always
  returns to the player's own history.
- The queue filter lists the common queues (ranked, normal, ARAM, rotating modes) even before
  any of their games are loaded, and asks Riot for that queue's games, so older games of a queue
  are found too. The side panels then describe that queue's last 20 games. Queue names use the
  client's description (e.g. "Draft Pick" instead of the shared "Normal").
- Replays in the game detail, through the League client: a download icon button (with a progress
  bar while downloading), then a play icon button that opens it in League; otherwise the reason
  there is none (older patch, expired, mode without replays, replays turned off). Watching is
  disabled during a game. A folder button opens the replay folder. Works for other players' games
  too.
- Game detail has two tabs: "Overview" (both teams, as before) and "Details", a table of every
  player's stats side by side, grouped into Combat, Damage, Vision and Gold & objectives:
  multi-kills, sprees, first blood, time alive and dead, damage by type, damage taken and
  mitigated, healing and shielding, crowd control, building and objective damage, wards, gold
  spent and takedowns. The best value in each row is highlighted; rows nobody scored in are left
  out.
- Player tabs in the title bar: opening a player (search, game detail, the side panels) opens
  their history in a tab with their icon and Riot ID, or switches to it if already open. Your own
  tab is always first; other tabs close with × or a middle click (at most 10, oldest closed
  first). Each tab keeps its games, filter and scroll position; switching accounts closes them.
- Game detail shows each team's objectives with the client's icons and counts: towers, dragons and Baron always;
  inhibitors, voidgrubs, Rift Herald and Atakhan when taken. Hover for the name.
- Game detail: both teams' tables use the same column widths, so they line up.
- Pages use more of wide windows (up to 82rem instead of 48rem).
- Match history has two columns: on the left a queue filter, an overview of the last 20 games
  (wins/losses with streak, average KDA, kill participation, damage share, CS per minute, sides),
  champions played, and players met more than once with and against (each panel always shown,
  with a note when empty); on the right the games, loaded 20 at a time.
- Game rows are denser: KDA with ratio and kill participation, damage share, items, a multi-kill
  badge, and both teams' players with champion and name, each clickable (shown from the
  smallest window size; names are shortened on narrow windows). Rows are tinted by result.
- Ranked records show only wins when the client reports 0 losses, which it does for other
  players below Master, instead of a misleading 100% win rate.

- Home: profile header with the player's profile icon, name and tag, level and region, and the
  game status as a coloured pill; a "Recent games" section ready for match history.
- Home: ranked standing inside the player card, with Solo/Duo and Flex (tier emblem, tier,
  division, LP, wins/losses and win rate, or "Unranked" with placement games left) and the best
  finish last season. Read from the LCU (`/lol-ranked/v1/current-ranked-stats`) and kept current
  from client events. Tier emblems are the client's original images, bundled in the app.

### Added

- SGP match history returns full games: mode, map, both teams (win, bans, objectives) and every
  player (Riot ID, champion, level, KDA, CS, gold, damage, vision, items, summoner spells, runes,
  augments, position). Missing or odd stats fall back to defaults instead of failing the page.
- Player lookup through the League client: Riot IDs (`Name#TAG`, any script, case and spacing
  forgiving) resolve to the player's puuid, official spelling, level and icon; typed errors for
  invalid input, unknown players and a closed client.
- Ranked standing for any player on the region (`/lol-ranked/v1/ranked-stats/{puuid}`), in the
  same shape as the player's own.
- Match history API for the renderer: `player:lookup`, `player:get`, `player:ranked`,
  `match-history:get` (pages of up to 20 games with `hasMore`) and `game-data:names`. Inputs are
  validated in main; results and errors come back as data with plain-language messages.
- `lcu-asset://` protocol: serves images from the League client to the renderer through main:
  profile, champion, item, summoner spell, rune, rune style and augment icons. Only these kinds
  with numeric ids are served (item, spell, rune and augment paths come from the client's
  game-data lists); the page may use it for images only.
- Icon requests to the client are limited to 4 at a time with duplicates shared, so loading a
  page of games no longer stalls the League client's API.
- Game data from the client (items, summoner spells, runes, augments, champions, queues): ids
  mapped to names in the client's language and to icons, loaded once and reloaded after a client
  restart.

### Fixed

- Requests to Riot that get no answer (dropped or stale connection, timeout) or a server error
  (5xx) are retried once before showing an error; the cause is logged in the main process.
- Errors loading a player or checking Riot's servers have a "Try again" button; before, only an
  app restart recovered from them.
- A replay whose file was deleted from the replay folder shows "Download replay" again and can be
  downloaded; before, it kept showing "Watch replay" because the League client still listed it.
- Logging out of the League client and back in to the same account keeps other players' tabs
  open; they are only closed when a different account logs in.
- Game rows show all of a player's augments in six slots (empty slots for augments not picked);
  before, only the first four. Each augment has a border in its rarity's colour (silver, gold,
  prismatic), read from the client's augment data.

## [0.4.0] - 2026-12-02

### Added

- SGP host resolution: each endpoint maps to the client's `league_edge` or
  `player_platform_edge` host and to the token it needs. Only `https` hosts under
  `.sgp.pvp.net` are accepted, so tokens cannot be sent elsewhere. Typed `SgpError`.
- SGP token provider: RSO and session tokens fetched through the LCU, cached until shortly
  before they expire, shared between concurrent callers, refreshed and retried once after a
  403, and dropped on reset.
- SGP client: read-only HTTPS requests with the right token per endpoint, no redirects, zod
  validation of every response, and typed errors (`HTTP`, `RATE_LIMITED`, `TIMEOUT`, `NETWORK`,
  `INVALID_RESPONSE`, `INVALID_INPUT`, …). First endpoint: summoner by puuid.
- SGP cache and rate limiter: results cached per endpoint (summoner 5 min) with shared
  in-flight loads; requests to each host run one at a time at least 300 ms apart, a 429 pauses
  the host for `Retry-After` (requests fail fast meanwhile), and at most 20 can queue.
- SGP service: after login, reads the SGP hosts, platform id and tokens from the client and
  checks once that both hosts answer; reports `unavailable` / `checking` / `ok` / `error` with
  plain-language errors. Tokens and cached results are dropped on logout or account change.
  Match history endpoint (first page, summary fields).
- `docs/sgp.md`: SGP hosts, tokens, endpoints and errors verified against a live client.

### Changed

- Settings: the region is now read-only and comes from the League client; a "Remote data" row
  in About shows whether Riot's servers can be reached, with a Check again button
  (`sgp:status`, `sgp:check`, `sgp:status-changed` IPC). The stored region override is unused.

## [0.3.0] - 2026-12-02

### Added

- Settings store: JSON file with zod validation (install directory, region override, sidebar
  collapsed). Invalid or corrupt values fall back to defaults per field; updates are validated
  before saving and written atomically.
- Settings service (`get`, `update`, `onChange`), loaded from the app data folder at startup.
  A configured install directory is checked first when looking for the League client.
- App shell: collapsible left sidebar (Home, Settings, Match history placeholder) with the
  connection indicator, content on the right. The collapsed state is saved.
- Settings page: League install folder and region override, saved through `settings:get` /
  `settings:update` IPC. Invalid input is rejected in the main process and shown inline.
- Home shows the logged-in summoner (name, tag, level) and the current game status, updated live
  from client events. Loading retries while the client is starting or not logged in.
- Settings shows the app version in an About section.
- Custom title bar in the app's colours with the sidebar toggle and app name; the native
  window buttons stay (snap layouts keep working). The File/Edit/View menu bar is gone; in
  development F12 / Ctrl+Shift+I open DevTools and Ctrl+R reloads.

### Changed

- New "Midnight & Lavender" colour palette: deep navy surfaces with a pale lavender accent.
  Colours are defined once as named roles in `index.css` instead of Tailwind colour classes in
  each component.
- `lcu:status` / `lcu:status-changed` IPC replaced by `client:state` / `client:state-changed`,
  which carry `{ status, summoner, phase }`.

## [0.2.0] - 2026-12-02

### Added

- LCU credential discovery: lockfile in the configured or default install directory, falling back
  to the running `LeagueClientUx` process (its install directory, then its arguments).
- LCU REST client: basic auth, JSON in/out, certificate checks relaxed only for the local LCU,
  typed `LcuError` codes (`NOT_CONNECTED`, `HTTP`, `TIMEOUT`, `BAD_RESPONSE`).
- LCU websocket: subscribes to all JSON API events and emits parsed `{ uri, eventType, data }`
  events; malformed or unrelated frames are ignored.
- LCU connection manager: polls for the client, connects, detects client exit and reconnects with
  fresh credentials; failed connects retry with capped exponential backoff. Stale lockfiles left
  by a crashed client are ignored.
- League client connection status in the UI (`lcu:status` / `lcu:status-changed` IPC,
  `getConnectionStatus` / `onConnectionStatusChange` on `window.api`).
- `docs/lcu.md`: LCU behaviour verified against a live client.

## [0.1.0] - 2026-12-02

### Added

- Project scaffold: Electron + electron-vite, React, Tailwind CSS v4, Vitest, ESLint, Prettier,
  electron-builder (Windows NSIS).
- Secure Electron defaults: context isolation, sandboxed renderer, preload bridge (`window.api`).
- Placeholder module layout for LCU, SGP and the service layer.
- Project docs: CLAUDE.md, TODO.md, PLAN.md.
