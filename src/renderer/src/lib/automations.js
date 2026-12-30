/**
 * The automations that can be switched from the title bar. Each one is a setting (the same switch
 * as in Settings > Automation or Settings > ARAM Mayhem), so adding an automation here is adding a
 * row to this list. All are off until the player turns them on. The list is in the order a match
 * goes, and each automation names the moment it acts in (`group`, one of `AUTOMATION_GROUPS`).
 *
 * @typedef {{ key: 'autoAcceptMatch' | 'autoHonor' | 'autoPlayAgain' | 'autoStartMatch' | 'mayhemAutoItems' | 'mayhemAutoSpells' | 'autoRunes' | 'augmentRecognition' | 'itemAdvice', label: string, note: string, group: string }} Automation
 */

/** When an automation acts, in the order a match goes. */
export const AUTOMATION_GROUPS = ['Match found', 'Champion select', 'In the game', 'After the game']

/** @type {Automation[]} */
export const AUTOMATIONS = [
  {
    key: 'autoAcceptMatch',
    label: 'Accept the match',
    note: 'Accepts the match when one is found.',
    group: 'Match found',
  },
  {
    key: 'mayhemAutoItems',
    label: 'Import the item set',
    note: 'Adds your champion’s build as an item set in champion select.',
    group: 'Champion select',
  },
  {
    key: 'mayhemAutoSpells',
    label: 'Set summoner spells',
    note: 'Sets your champion’s most played summoner spells in champion select.',
    group: 'Champion select',
  },
  {
    key: 'autoRunes',
    label: 'Set the runes',
    note: 'Sets your champion’s most played rune page in champion select.',
    group: 'Champion select',
  },
  {
    key: 'augmentRecognition',
    label: 'Augment overlay',
    note: 'Shows augment tiers over the cards in ARAM: Mayhem. The first time, it downloads about 20 MB.',
    group: 'In the game',
  },
  {
    key: 'itemAdvice',
    label: 'AI item advice',
    note: 'Suggests items during the game with Gemini. Needs your API key (Settings, AI item advice).',
    group: 'In the game',
  },
  {
    key: 'autoHonor',
    label: 'Honor a teammate',
    note: 'Honors a random teammate after the game.',
    group: 'After the game',
  },
  {
    key: 'autoPlayAgain',
    label: 'Back to the lobby',
    note: 'Goes back to the lobby after the game, like the Play again button.',
    group: 'After the game',
  },
  {
    key: 'autoStartMatch',
    label: 'Start the next match',
    note: 'Starts the queue in the lobby after a game.',
    group: 'After the game',
  },
]

/**
 * How many of the automations are on.
 *
 * @param {Partial<Record<Automation['key'], boolean>> | null | undefined} settings
 */
export const enabledCount = (settings) => AUTOMATIONS.filter((a) => settings?.[a.key]).length
