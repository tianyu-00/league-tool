# Objective icons

`objectives.png` is `right_icons_grub.png` from the League of Legends client's
`rcp-fe-lol-match-history` plugin (© Riot Games), via Community Dragon
(`raw.communitydragon.org/latest/plugins/rcp-fe-lol-match-history/global/default/right_icons_grub.png`).
Original file, unmodified apart from the name.

It is a vertical sprite of seven 80×80 grey icons, top to bottom: tower, inhibitor, Baron, dragon,
Rift Herald, voidgrub, Atakhan. `ObjectiveIcon` in `components/icons.jsx` shows one frame of it as a
background image. If a new patch reorders the sprite,
update `OBJECTIVE_FRAMES` there.
