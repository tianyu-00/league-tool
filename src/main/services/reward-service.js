/** @typedef {import('../lcu/client.js').LcuClient} LcuClient */

/**
 * @template T
 * @typedef {({ ok: true } & T) | { ok: false, error: { code: string, message: string } }} Result
 */

/**
 * @typedef {{ id: string, name: string, quantity: number, icon: string | null }} RewardOption
 * @typedef {{ id: string, title: string, createdAt: string | null, min: number, max: number,
 *   options: RewardOption[] }} RewardGrant  A reward the client waits for the player to pick.
 * @typedef {{ id: string, name: string, quantity: number, icon: string | null }} MissionReward
 * @typedef {{ id: string, rewards: MissionReward[] }} MissionGroup
 * @typedef {{ id: string, title: string, max: number, groups: MissionGroup[] }} MissionClaim
 * @typedef {{ id: string, name: string, count: number,
 *   rewards: { name: string, icon: string | null }[] }} EventClaim  `rewards`: what is waiting, when
 *   the client lists it (the count is always known).
 * @typedef {{ grants: RewardGrant[], missions: MissionClaim[], events: EventClaim[] }} Rewards
 * @typedef {{ id: string, ok: boolean, message?: string }} ClaimResult
 */

const GRANTS_URI = '/lol-rewards/v1/grants'
const MISSIONS_URI = '/lol-missions/v1/missions'
const MISSION_URI = '/lol-missions/v1/player'
const EVENTS_URI = '/lol-event-hub/v1/events'
// Only the client's own game-data images are fetched, by a plain path.
const ICON_PATH = /^\/lol-game-data\/assets\/[\w\-./]+$/
const ID = /^[\w-]{1,64}$/
const MAX_ITEMS = 50
// After a claim: look again every 0.3 s, up to 4 s, for the client's list to catch up.
const SETTLE_MS = 300
const SETTLE_TRIES = 14

const fail = (/** @type {string} */ code, /** @type {string} */ message) => ({
  ok: /** @type {const} */ (false),
  error: { code, message },
})

const str = (/** @type {unknown} */ v) => (typeof v === 'string' ? v : '')
const int = (/** @type {unknown} */ v, fallback = 0) =>
  Number.isInteger(v) ? /** @type {number} */ (v) : fallback

/**
 * Collecting what the client holds for the player and claiming it: the same choices the client's
 * own reward screens offer, made from one page. Nothing here is a reward the player could not
 * claim in the client.
 *
 * @param {{
 *   lcu: Pick<LcuClient, 'get' | 'getRaw' | 'post' | 'put'>,
 *   wait?: (ms: number) => Promise<void>,
 * }} deps
 */
export function createRewardService({
  lcu,
  wait = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  /** @type {Map<string, string | null>} */
  const icons = new Map()

  /** @param {unknown} path @returns {Promise<string | null>} a data URL, or null */
  async function icon(path) {
    if (typeof path !== 'string' || !ICON_PATH.test(path) || path.includes('..')) return null
    if (icons.has(path)) return icons.get(path) ?? null
    try {
      const raw = await lcu.getRaw(path)
      const type = raw.contentType?.split(';')[0] ?? ''
      const url = /^image\//.test(type)
        ? `data:${type};base64,${raw.data.toString('base64')}`
        : null
      icons.set(path, url)
      return url
    } catch {
      return null // not cached: tried again next time
    }
  }

  /** @param {any} reward @returns {Promise<RewardOption>} */
  async function option(reward) {
    return {
      id: str(reward?.id),
      name: str(reward?.localizations?.title) || str(reward?.description) || 'Reward',
      quantity: int(reward?.quantity, 1),
      icon: await icon(reward?.media?.iconUrl),
    }
  }

  /**
   * @param {any} grant
   * @returns {Promise<RewardGrant | null>}
   */
  async function normaliseGrant(grant) {
    const info = grant?.info
    const group = grant?.rewardGroup
    if (info?.status !== 'PENDING_SELECTION' || !ID.test(str(info?.id))) return null
    const options = await Promise.all(
      (Array.isArray(group?.rewards) ? group.rewards : []).map(option),
    )
    if (options.length === 0) return null
    const cfg = group?.selectionStrategyConfig
    const max = Math.max(1, int(cfg?.maxSelectionsAllowed, 1))
    const min = Math.min(max, Math.max(1, int(cfg?.minSelectionsAllowed, 1)))
    // The client's group names are often a placeholder; the reward's own name says more.
    const groupTitle = str(group?.localizations?.title)
    const title =
      groupTitle && !/placeholder/i.test(groupTitle)
        ? groupTitle
        : options.map((o) => o.name).join(' / ')
    return { id: info.id, title, createdAt: str(info?.dateCreated) || null, min, max, options }
  }

  async function loadGrants() {
    const raw = await lcu.get(GRANTS_URI)
    const list = await Promise.all((Array.isArray(raw) ? raw : []).map(normaliseGrant))
    return /** @type {RewardGrant[]} */ (list.filter(Boolean))
  }

  /** @param {any} mission @returns {Promise<MissionClaim | null>} */
  async function normaliseMission(mission) {
    if (mission?.status !== 'SELECT_REWARDS' || !ID.test(str(mission?.id))) return null
    /** @type {Map<string, any[]>} */
    const byGroup = new Map()
    for (const reward of Array.isArray(mission.rewards) ? mission.rewards : []) {
      const key = str(reward?.rewardGroup)
      byGroup.set(key, [...(byGroup.get(key) ?? []), reward])
    }
    const groups = await Promise.all(
      [...byGroup].map(async ([id, rewards]) => ({
        id,
        rewards: await Promise.all(
          rewards.map(async (r) => ({
            id: str(r?.itemId),
            name: str(r?.description) || 'Reward',
            quantity: int(r?.quantity, 1),
            icon: await icon(r?.iconUrl),
          })),
        ),
      })),
    )
    if (groups.length === 0) return null
    const max = Math.max(1, Math.min(groups.length, int(mission.selectMaxGroupCount, 1)))
    return { id: mission.id, title: str(mission.title) || 'Mission', max, groups }
  }

  async function loadMissions() {
    const raw = await lcu.get(MISSIONS_URI)
    const list = await Promise.all((Array.isArray(raw) ? raw : []).map(normaliseMission))
    return /** @type {MissionClaim[]} */ (list.filter(Boolean))
  }

  /**
   * What an event has waiting: the options in the `Unselected` state in its reward track and
   * bonus items (what the count counts). A failure only leaves the list empty.
   *
   * @param {string} eventId
   * @returns {Promise<{ name: string, icon: string | null }[]>}
   */
  async function eventRewards(eventId) {
    const found = []
    for (const list of ['items', 'bonus-items']) {
      try {
        const items = await lcu.get(`${EVENTS_URI}/${eventId}/reward-track/${list}`)
        for (const item of Array.isArray(items) ? items : []) {
          for (const o of Array.isArray(item?.rewardOptions) ? item.rewardOptions : []) {
            if (o?.state === 'Unselected') found.push(o)
          }
        }
      } catch {
        // the count is still shown
      }
    }
    return Promise.all(
      found.map(async (o) => ({
        name: str(o.rewardName) || 'Reward',
        icon: await icon(o.thumbIconPath),
      })),
    )
  }

  /**
   * The client answers a claim before its own lists catch up (about a second later for rewards and
   * events), so a list read straight after would still show what was just claimed. Waits until
   * `gone()` says the claimed ones are off the list, for a few seconds at most.
   *
   * @param {() => Promise<boolean>} gone
   */
  async function settle(gone) {
    for (let attempt = 0; attempt < SETTLE_TRIES; attempt++) {
      try {
        if (await gone()) return
      } catch {
        return // the lists could not be read: the page will say so itself
      }
      await wait(SETTLE_MS)
    }
  }

  /** Events with something to claim, by id (the count only). */
  async function eventsWaiting() {
    const raw = await lcu.get(EVENTS_URI)
    return new Set(
      (Array.isArray(raw) ? raw : [])
        .filter((e) => int(e?.eventInfo?.unclaimedRewardCount, 0) > 0)
        .map((e) => str(e?.eventId)),
    )
  }

  async function loadEvents() {
    const raw = await lcu.get(EVENTS_URI)
    /** @type {EventClaim[]} */
    const events = []
    for (const e of Array.isArray(raw) ? raw : []) {
      const count = int(e?.eventInfo?.unclaimedRewardCount, 0)
      if (count > 0 && ID.test(str(e?.eventId))) {
        events.push({
          id: e.eventId,
          name: str(e?.eventInfo?.eventName) || 'Event',
          count,
          rewards: await eventRewards(e.eventId),
        })
      }
    }
    return events
  }

  /**
   * A part that fails to load is empty, so one broken endpoint does not hide the others.
   *
   * @template T
   * @param {() => Promise<T[]>} load
   * @returns {Promise<{ items: T[], failed: boolean }>}
   */
  const part = (load) =>
    load().then(
      (items) => ({ items, failed: false }),
      () => ({ items: [], failed: true }),
    )

  /** @param {Error | unknown} error */
  const message = (error) => /** @type {Error} */ (error)?.message ?? 'The client refused.'

  return {
    /** @returns {Promise<Result<Rewards & { failed: string[] }>>} */
    async list() {
      const [grants, missions, events] = await Promise.all([
        part(loadGrants),
        part(loadMissions),
        part(loadEvents),
      ])
      if (grants.failed && missions.failed && events.failed) {
        return fail('UNAVAILABLE', 'Could not read your rewards from the League client.')
      }
      return {
        ok: true,
        grants: grants.items,
        missions: missions.items,
        events: events.items,
        failed: [
          ...(grants.failed ? ['grants'] : []),
          ...(missions.failed ? ['missions'] : []),
          ...(events.failed ? ['events'] : []),
        ],
      }
    },

    /**
     * Claims what the player ticked. A grant or mission that offers more than can be taken needs
     * the player's choice (`choices`); one that offers no more than allowed takes everything.
     *
     * @param {unknown} request  `{ kind: 'grant' | 'mission' | 'event', items: { id, choices? }[] }`
     * @returns {Promise<Result<{ results: ClaimResult[] }>>}
     */
    async claim(request) {
      const { kind, items } = /** @type {any} */ (request ?? {})
      if (
        !['grant', 'mission', 'event'].includes(kind) ||
        !Array.isArray(items) ||
        items.length === 0 ||
        items.length > MAX_ITEMS ||
        !items.every(
          (i) =>
            ID.test(str(i?.id)) &&
            (i.choices === undefined ||
              (Array.isArray(i.choices) && i.choices.every((c) => typeof c === 'string'))),
        )
      ) {
        return fail('INVALID_INPUT', 'Invalid request.')
      }
      /** @type {ClaimResult[]} */
      const results = []
      try {
        if (kind === 'grant') {
          const known = new Map((await loadGrants()).map((g) => [g.id, g]))
          // The group id and the options come from the client, not from the page.
          const raw = await lcu.get(GRANTS_URI)
          const groupOf = new Map(
            (Array.isArray(raw) ? raw : []).map((g) => [
              str(g?.info?.id),
              str(g?.info?.rewardGroupId),
            ]),
          )
          for (const { id, choices } of items) {
            const grant = known.get(id)
            if (!grant) {
              results.push({ id, ok: false, message: 'It is not waiting to be claimed any more.' })
              continue
            }
            const valid = new Set(grant.options.map((o) => o.id))
            const picked = choices ?? (grant.options.length <= grant.max ? [...valid] : [])
            if (
              picked.length < grant.min ||
              picked.length > grant.max ||
              !picked.every((c) => valid.has(c))
            ) {
              results.push({ id, ok: false, message: 'Choose a reward first.' })
              continue
            }
            try {
              await lcu.post(`${GRANTS_URI}/${id}/select`, {
                grantId: id,
                rewardGroupId: groupOf.get(id) ?? '',
                selections: picked,
              })
              results.push({ id, ok: true })
            } catch (error) {
              results.push({ id, ok: false, message: message(error) })
            }
          }
          const claimed = new Set(results.filter((r) => r.ok).map((r) => r.id))
          await settle(async () => !(await loadGrants()).some((g) => claimed.has(g.id)))
        } else if (kind === 'mission') {
          const known = new Map((await loadMissions()).map((m) => [m.id, m]))
          for (const { id, choices } of items) {
            const mission = known.get(id)
            if (!mission) {
              results.push({ id, ok: false, message: 'It is not waiting to be claimed any more.' })
              continue
            }
            const valid = new Set(mission.groups.map((g) => g.id))
            const picked = choices ?? (mission.groups.length <= mission.max ? [...valid] : [])
            if (
              picked.length < 1 ||
              picked.length > mission.max ||
              !picked.every((c) => valid.has(c))
            ) {
              results.push({ id, ok: false, message: 'Choose a reward first.' })
              continue
            }
            try {
              await lcu.put(`${MISSION_URI}/${id}`, { rewardGroups: picked })
              results.push({ id, ok: true })
            } catch (error) {
              results.push({ id, ok: false, message: message(error) })
            }
          }
          const claimed = new Set(results.filter((r) => r.ok).map((r) => r.id))
          await settle(async () => !(await loadMissions()).some((m) => claimed.has(m.id)))
        } else {
          const known = new Set((await loadEvents()).map((e) => e.id))
          for (const { id } of items) {
            if (!known.has(id)) {
              // Claiming a reward elsewhere can clear it here too: nothing left is not a failure.
              results.push({ id, ok: true, message: 'Nothing left to claim.' })
              continue
            }
            try {
              await lcu.post(`${EVENTS_URI}/${id}/reward-track/claim-all`)
              results.push({ id, ok: true })
            } catch (error) {
              results.push({ id, ok: false, message: message(error) })
            }
          }
          const claimed = new Set(results.filter((r) => r.ok).map((r) => r.id))
          await settle(async () => {
            const waiting = await eventsWaiting()
            return ![...claimed].some((id) => waiting.has(id))
          })
        }
      } catch {
        return fail('FAILED', 'Could not read your rewards from the League client.')
      }
      return { ok: true, results }
    },
  }
}

/** @typedef {ReturnType<typeof createRewardService>} RewardService */
