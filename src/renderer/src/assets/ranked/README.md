# Ranked emblems

Tier emblems from the League of Legends client (© Riot Games), taken from the client's
`rcp-fe-lol-static-assets` plugin via Community Dragon
(`raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/ranked-emblem/`).

The files are the originals, unmodified: a 16:9 canvas (1280×720; emerald and platinum are
2560×1440) with the emblem in the middle. `components/RankEmblem.jsx` frames them with one shared
square so their relative sizes match the client. To update after new emblem art, download the ten
`emblem-<tier>.png` files again.

## Unranked emblem (`unranked.png`)

The full emblems have no unranked version upstream. `unranked.png` (500×500, transparent) is the
unranked emblem supplied for this project; it is already square and framed like the tier emblems,
so `RankEmblem.jsx` shows it whole.

## Mini crests (`mini/`)

Small flat tier icons (wings around a coloured gem) from the same plugin's `ranked-mini-crests`
folder (`.../images/ranked-mini-crests/<tier>.svg`). Original SVGs, unmodified; 1–3 KB each and
sharp at any size, so they suit small spots such as lists and inline text. Includes
`unranked.svg`; the full emblems have no unranked version. TFT variants (`<tier>_tft.svg`,
`unranked-tft.svg`) exist upstream but look nearly identical and are not included.
