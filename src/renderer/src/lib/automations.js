/**
 * The automations that can be switched from the title bar. Each one is a setting (the same switch
 * as in Settings > Automation or Settings > ARAM Mayhem), so adding an automation here is adding a
 * row to this list. All are off until the player turns them on.
 *
 * @typedef {{ key: 'autoAcceptMatch' | 'mayhemAutoItems' | 'mayhemAutoSpells' | 'augmentRecognition', label: string, note: string }} Automation
 * @type {Automation[]}
 */
export const AUTOMATIONS = [
  {
    key: 'autoAcceptMatch',
    label: 'Accept the match',
    note: 'Clicks Accept when a match is found.',
  },
  {
    key: 'mayhemAutoItems',
    label: 'Import the item set',
    note: 'In an ARAM: Mayhem champion select, adds the champion’s build as an item set.',
  },
  {
    key: 'mayhemAutoSpells',
    label: 'Set summoner spells',
    note: 'In an ARAM: Mayhem champion select, sets the most played pair.',
  },
  {
    key: 'augmentRecognition',
    label: 'Augment overlay',
    note: 'In an ARAM: Mayhem game, reads the augment choice off your screen and shows each one’s tier over the cards. The first time it downloads about 20 MB.',
  },
]

/**
 * How many of the automations are on.
 *
 * @param {Partial<Record<Automation['key'], boolean>> | null | undefined} settings
 */
export const enabledCount = (settings) => AUTOMATIONS.filter((a) => settings?.[a.key]).length
