# Augment recognition

How the app tells which augments an ARAM: Mayhem (and Arena) game offers. Arena uses the same
augment choice screen, so the same reading runs there; only the vocabulary differs (Arena's
augments, not Mayhem's `ARAM_` ones). Not yet checked against a real Arena game.

For Mayhem: The Live Client Data API has no augment
data and the app never reads the game's memory, so it looks at the screen instead.

## What the screen looks like (measured on 2560x1440, client language zh_CN)

- 3 or 4 cards (the count can differ), always centred on the window, 425 px wide, 490 px apart
  (centres at 790/1280/1770 for three, 545/1035/1525/2015 for four). Everything scales with the
  window height.
- The name is one line of large white text at y 568-618, centred on the card, in the client's
  language. Rarity shows in the card's border colour, but the app takes rarity from the client's
  augment list once the name is known, so it never judges colours.
- Some augments share an icon (炼狱龙魂 and 海克斯科技龙魂; 超坚定风采 and 豪猪), so icons cannot
  identify them; the name can.
- Seeing the choice on screen: the card's top edge is bright (luminance 80+) and its inside is a
  flat dark panel (about 14, spread under 10) at rows 840-880 or at rows 522-556 (between the icon
  and the name). Either is enough: resting the mouse on a card makes the game show a description
  tooltip over the lower part of the cards, which broke the first band (found live: the overlay
  vanished as the player hovered to pick); on every sample card both bands are flat (spread 1). The game behind is never both. The
  count is the largest n whose card positions all pass.

## Reading the names

- tesseract.js, one line at a time, with the full `4.0.0` model (about 20 MB for Chinese, from the
  jsdelivr CDN, downloaded once into `userData/tessdata-4.0.0` the first time the setting is used;
  nothing about the player is sent). The small default (`best_int`, 1.7 MB, `userData/tessdata`)
  reads the sample cards as well with the current strip but less confidently (邦！: 80 to 86
  against 91 to 94), and was the less robust one on every earlier variant, so the owner chose the
  larger model. About 50 to 90 ms per card. The client locale comes from
  `/riotclient/region-locale`; supported: zh_CN, zh_TW, en_*, ja_JP, ko_KR (the rest report "not
  supported").
- **The strip matters more than the model or any setting.** The strip is 340 x 55 px starting at
  y = 565 (1440p layout), centred on the card: just the name line, so the icon, the tags and the
  description are out of it. (The owner's earlier tool used this framing; my first strip, 380 x 50
  from y = 568, misread several names and led me to a restricted character list and a 20 MB model.)
  With this strip, on the eight sample screens (25 cards, three of them names that failed live:
  急急小子, 闪现向前 and 邦！) every combination tried read all 25 right with none wrong: both the
  small and the full 4.0.0 model, normal size, 2x and 3x, plain or greyscale + contrast stretch +
  inverted. Reading freely (no character restriction) is better: restricted to the characters of
  augment names the reader answers with real characters for glyphs it cannot read ("坚真" for 邦！,
  which matched 坚韧), while free it reads 邦！ as "邦 !" at confidence 80 to 94. So: no
  restriction and no preprocessing; normal size first (enlarging with `nativeImage.resize`
  softens the text).
- A card that still reads as unknown is read again on the next pictures (normal size twice, then
  2x), and a card that was told keeps its answer.
- Matching: the text is compared with every augment name with punctuation stripped, so "邦 !" and
  "邦！" both reduce to "邦", and also by the letters alone (Chinese, Japanese, Korean), because the
  reader turns a row of ！ into digits ("小蜜蜂！！！" came out as "小蜜蜂11!"). Two augments that
  differ only in a mark (罪恶快感 and 罪恶快感！) are told apart by the mark the reader saw, else
  the plain one. An exact reading wins; otherwise up to a quarter of the name may be
  wrong, and only if the runner-up is further away; a one-character name must be exact. Anything
  else is shown as unknown, never guessed.

## Checking a reading

Found in live games (2026-12-03): with the reader limited to the characters in augment names, 邦！
(one character and a thin mark) came out as "坚真", which fuzzily matched 坚韧, and the overlay showed
坚韧's stats on the wrong card. Whatever the reader says, two checks stand between a reading and the
overlay:

- **Width.** Names are about 25 to 27.4 px per character on the 1440p layout (measured on 22 cards,
  with a full-width mark such as ： taking a whole cell and a closing ！ only 4 to 27 px). The width
  of the bright text in the strip (`textWidth`, the widest run, so the sparkles around prismatic
  cards do not count) must fit the matched name (`fitsWidth`): 坚韧 needs 46 to 61 px and the text
  was 33. Names with Latin letters are not checked (their characters vary in width).
- **At least one real augment.** The scoreboard that Tab opens has the same shape as the cards
  (bright edge over a flat dark panel), and showed up as "cards" with names that matched nothing.
  If no card of a detection matches an augment, nothing is shown (it is read a few more times in
  case the cards were still moving).

Through the real pipeline (Electron's capture and crop, the reader, matching, both checks) the eight
sample screens give 25 of 25 cards right and none wrong.

## Capturing

- Electron `desktopCapturer` on the primary display (the overlay covers the same display). Only the
  card areas of the picture are read; it is never stored or sent. The game must be visible there
  (borderless or windowed; exclusive fullscreen returns a black frame) and nothing may cover the
  cards.
- Why the display and not the game window: capturing the window renders a thumbnail of every open
  window first and took 1 to 3 s here whatever the size (once with many browser windows open); the
  display takes about 0.45 s (measured at 640x360, 1280x720 and 2560x1440: the size does not
  matter, the capture itself does). The service takes one picture after another, only inside a
  Mayhem game. This approach is how the owner built it before.
- The first picture that shows every card position is read at once; a read that caught the names
  mid-animation is corrected by the next picture, because a cheap fingerprint of the name lines
  changes (the same fingerprint tells a reroll from the same cards). Two pictures in a row
  without cards clear the offer (a reroll flips the cards, which gives a blank picture or one
  with only one or two cards in place, and the overlay must not blink); a picture with one or two
  cards changes nothing. A card that reads as unknown is read again up to three times.
- Latency is mostly the capture itself (1 to 3 s). Faster would need a persistent capture stream
  of the game window, which on Windows 11 may draw a yellow "being captured" border around the
  game, so it needs testing before it is worth building.

## The overlay

- `overlay-service` turns the offer, the champion's OP.GG augment stats and arammayhem.com combos
  into what is drawn: a box per card (name, tier, pick rate, performance score; a glow when the
  augment is in a combo) and a panel of the combos that include an offered augment, best first (six
  rows, then "+N more", red if a hidden one is a trap). No win rates are shown.
- `src/main/overlay/window.js`: a transparent, frameless, `focusable: false`, always-on-top
  (`screen-saver` level), click-through window over the primary display. Windows trims a new window
  to the work area, so the exact display bounds are set after creating it (checked: 2560x1440, not
  1392). It is created when the first offer arrives and destroyed when the game ends.
- The page (`src/renderer/overlay.html`, `src/renderer/src/overlay`) is laid out for 1440 px of
  height and scaled to the window; the card positions come from the shared `cardCentres`. Its
  preload is separate and self-contained: with two preload entries the bundler split the channel
  names into a chunk, which a sandboxed preload cannot load (found by running the built page).
- The champion is the one from champion select. Starting the app in the middle of a game has no
  champion, so nothing shows (a fallback is later work).

## Not done

- Which augment the player picked (needs screenshots of the augment row after a pick).
- Trying the overlay in a real game: only the page and the window were checked, over screenshots
  and the desktop. Whether it sits above the game (borderless fullscreen) is the open question.
- Other resolutions were only checked by scaling the 1440p screenshots.
