/**
 * Third-party stats shapes (OP.GG and arammayhem.com). Neither is an official API and both can
 * change without notice: every shape here has a matching zod schema in ./schemas.js and is
 * validated at the module boundary. Nothing outside src/main/stats should see raw responses.
 * Sources and verified response samples: docs/stats-sources.md.
 *
 * There are no augment win rates anywhere in these shapes, on purpose (Riot reportedly asks
 * developers not to publish them): augments carry a tier, a score and a pick rate only.
 */

/**
 * One way to build something (spells, starter items, core items, boots, last items).
 *
 * @typedef {Object} BuildOption
 * @property {number[]} ids  Summoner spell or item ids, in build order.
 * @property {number} games
 * @property {number} pickRate  0–1, share of the games within this group.
 * @property {number | null} winRate  0–1; null without games.
 */

/**
 * A skill order: the ability levelled at each level 1–15 (ultimates included).
 *
 * @typedef {Object} SkillOrder
 * @property {string[]} order  `Q` / `W` / `E` / `R`, 15 entries.
 * @property {number} games
 * @property {number} pickRate  0–1.
 * @property {number | null} winRate  0–1.
 */

/**
 * Which ability is maxed first, second, third, e.g. `['W', 'Q', 'E']`.
 *
 * @typedef {Object} SkillPriority
 * @property {string[]} order
 * @property {number} games
 * @property {number} pickRate  0–1.
 * @property {number | null} winRate  0–1.
 */

/**
 * A rune page to set: the two trees and nine runes (four of the main tree, two of the second, three
 * stat shards), with how often it is played.
 *
 * @typedef {Object} RunePage
 * @property {number} primaryStyleId
 * @property {number} subStyleId
 * @property {number[]} perkIds  Nine ids, in the order the client's page takes them.
 * @property {number} games
 * @property {number} pickRate
 * @property {number | null} winRate
 */

/**
 * A champion's build from OP.GG for a mode (normal ARAM for Mayhem, which has no build data of its
 * own): every option OP.GG lists, best first by games (at most 50 per group).
 *
 * @typedef {Object} ChampionBuild
 * @property {number} championId
 * @property {number} games  Games behind the data (all options together).
 * @property {BuildOption[]} summonerSpells
 * @property {BuildOption[]} starterItems
 * @property {BuildOption[]} coreItems
 * @property {BuildOption[]} boots
 * @property {BuildOption[]} lastItems
 * @property {RunePage[]} runePages  Rune pages, most played first (empty where the data has none).
 * @property {{ position: string, roleRate: number }[]} positions  The roles the champion is played
 *   in, most played first (Summoner's Rift data; `ADC`, `SUPPORT` ...).
 * @property {SkillOrder[]} skillOrders
 * @property {SkillPriority[]} skillPriorities
 */

/**
 * How good an augment is for a champion in Mayhem (OP.GG). Ids are the client's Mayhem augment
 * ids (1000+ in the client's augment list).
 *
 * @typedef {Object} AugmentStat
 * @property {number} id
 * @property {number} tier  0 (best) to 5.
 * @property {number} score  0–100, OP.GG's performance score.
 * @property {number} pickRate  0–1.
 */

/**
 * A champion's place in the Mayhem tier list (OP.GG).
 *
 * @typedef {Object} ChampionTier
 * @property {number} championId
 * @property {number} tier  1 (best) and up.
 * @property {number} rank  1 = best.
 */

/**
 * A curated augment combo for a champion, as arammayhem.com publishes it (CC BY 4.0, credit
 * "Data: arammayhem.com"), before its augments are matched to the client's ids.
 *
 * @typedef {Object} ArammayhemCombo
 * @property {number} id
 * @property {string} championKey  Riot champion key, e.g. `TahmKench`.
 * @property {{ slug: string, names: Record<string, string> }[]} augments  Site slug and the
 *   name per site locale (`en`, `zh-CN`, `ja-JP`, `ko-KR`, `es-MX`, `zh-TW`, `vi-VN`).
 * @property {string[]} tags  Editorial tags: `strong`, `god`, `trap`, `blackTech`,
 *   `entertainment`, `bug`; others may appear.
 * @property {string | null} url  Combo page on arammayhem.com; null if not an arammayhem.com link.
 */

/**
 * A combo with its champion and augments matched to the client's ids.
 *
 * @typedef {Object} MayhemCombo
 * @property {number} id
 * @property {number} championId
 * @property {number[]} augmentIds  Client Mayhem augment ids.
 * @property {string[]} tags
 * @property {string | null} url
 */

export {}
