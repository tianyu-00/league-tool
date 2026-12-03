# Augment recognition

How the app tells which augments an ARAM: Mayhem game offers. The Live Client Data API has no augment
data and the app never reads the game's memory, so it looks at the League window instead.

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
  flat dark panel (about 14, spread under 10) at rows 840-880. The game behind is never both. The
  count is the largest n whose card positions all pass.

## Reading the names

- tesseract.js, one line at a time, restricted to the characters that occur in the client's Mayhem
  augment names (656 for zh_CN). Without the restriction 鞭挞 came out as 甘拓 and matched the wrong
  augment; with it 19 of 19 cards in the six sample screens matched. About 170 ms per card.
- Language data: chi_sim is 2.4 MB, downloaded once into `userData/tessdata` the first time the
  setting is used. The client locale comes from `/riotclient/region-locale`; supported: zh_CN,
  zh_TW, en_*, ja_JP, ko_KR (the rest report "not supported").
- Matching: the text is compared with every augment name; an exact reading wins; otherwise up to
  a quarter of the name may be wrong, and only if the runner-up is further away. Anything else is
  shown as unknown, never guessed.

## Capturing

- Electron `desktopCapturer`, window source titled `League of Legends (TM) Client`. The game must be
  visible (borderless or windowed); exclusive fullscreen is not verified.
- Cost: every call renders a thumbnail of every open window, so it took about 1 s (3 s with many
  browser windows open) here whatever the size. The service therefore polls every 3 s and only
  inside a Mayhem game. A persistent capture stream in a hidden window would be cheaper.
- A new offer must hold still for two pictures before it is read (the cards slide in). A cheap
  fingerprint of the name lines tells a reroll from the same cards.

## Not done

- Which augment the player picked (needs screenshots of the augment row after a pick).
- Any display of the offer (the overlay, step 8).
- Other resolutions were only checked by scaling the 1440p screenshots.
