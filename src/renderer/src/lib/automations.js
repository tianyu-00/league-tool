/**
 * The automations that can be switched from the title bar. Each one is a setting (the same switch
 * as in Settings > Automation or Settings > ARAM Mayhem), so adding an automation here is adding a
 * row to this list. All are off until the player turns them on.
 *
 * @typedef {{ key: 'autoAcceptMatch' | 'autoHonor' | 'autoPlayAgain' | 'autoStartMatch' | 'mayhemAutoItems' | 'mayhemAutoSpells' | 'autoRunes' | 'augmentRecognition', label: string, note: string }} Automation
 * @type {Automation[]}
 */
export const AUTOMATIONS = [
  {
    key: 'autoAcceptMatch',
    label: 'Accept the match',
    note: 'Accepts the match when one is found.',
  },
  {
    key: 'autoHonor',
    label: 'Honor a teammate',
    note: 'Honors a random teammate after the game.',
  },
  {
    key: 'autoPlayAgain',
    label: 'Back to the lobby',
    note: 'Goes back to the lobby after the game, like the Play again button.',
  },
  {
    key: 'autoStartMatch',
    label: 'Start the next match',
    note: 'Starts the queue in the lobby after a game, up to a set number of games in a row.',
  },
  {
    key: 'mayhemAutoItems',
    label: 'Import the item set',
    note: 'Adds your champion’s build as an item set in champion select.',
  },
  {
    key: 'mayhemAutoSpells',
    label: 'Set summoner spells',
    note: 'Sets your champion’s most played summoner spells in champion select.',
  },
  {
    key: 'autoRunes',
    label: 'Set the runes',
    note: 'Sets your champion’s most played rune page in champion select.',
  },
  {
    key: 'augmentRecognition',
    label: 'Augment overlay',
    note: 'Shows augment tiers over the cards in ARAM: Mayhem. The first time, it downloads about 20 MB.',
  },
]

/**
 * How many of the automations are on.
 *
 * @param {Partial<Record<Automation['key'], boolean>> | null | undefined} settings
 */
export const enabledCount = (settings) => AUTOMATIONS.filter((a) => settings?.[a.key]).length
