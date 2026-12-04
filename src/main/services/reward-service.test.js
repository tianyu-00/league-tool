import { describe, expect, it, vi } from 'vitest'
import { createRewardService } from './reward-service.js'

const ICON = '/lol-game-data/assets/ASSETS/Seasons/images/generic/Currency_Blue_Essence_212x212.png'

const grant = (id, status = 'PENDING_SELECTION', rewards = 1, max = 1) => ({
  info: { id, status, rewardGroupId: 'group-1', dateCreated: '2026-12-03T02:32:07.099+00:00' },
  rewardGroup: {
    localizations: { title: 'Placeholder Name for Reward Group DO NOT TRANSLATE' },
    selectionStrategyConfig: { minSelectionsAllowed: 1, maxSelectionsAllowed: max },
    rewards: Array.from({ length: rewards }, (_, i) => ({
      id: `reward-${i}`,
      quantity: 750,
      localizations: { title: `750 Blue Essence ${i}` },
      media: { iconUrl: ICON },
    })),
  },
})

function setup({ grants = [], missions = [], events = [] } = {}) {
  const replies = {
    '/lol-rewards/v1/grants': grants,
    '/lol-missions/v1/missions': missions,
    '/lol-event-hub/v1/events': events,
    '/lol-event-hub/v1/events/e2/reward-track/items': [
      { state: 'Locked', rewardOptions: [{ state: 'Selected', rewardName: 'claimed' }] },
    ],
    '/lol-event-hub/v1/events/e2/reward-track/bonus-items': [
      {
        state: 'Locked',
        rewardOptions: [
          { state: 'Unselected', rewardName: '750 Blue Essence', thumbIconPath: ICON },
        ],
      },
      { state: 'Locked', rewardOptions: [{ state: 'Locked', rewardName: 'later' }] },
    ],
  }
  const lcu = {
    get: vi.fn(async (path) => {
      if (!(path in replies)) throw new Error(`unexpected ${path}`)
      if (replies[path] instanceof Error) throw replies[path]
      return replies[path]
    }),
    getRaw: vi.fn(async () => ({ data: Buffer.from('png'), contentType: 'image/png' })),
    post: vi.fn(async () => ({})),
    put: vi.fn(async () => ({})),
  }
  return { lcu, service: createRewardService({ lcu, wait: async () => {} }), replies }
}

describe('listing what can be claimed', () => {
  it('lists only grants waiting for a pick, named after the reward, with the icon as data', async () => {
    const t = setup({ grants: [grant('g1'), grant('g2', 'FULFILLED')] })
    const result = await t.service.list()
    expect(result.ok).toBe(true)
    expect(result.grants).toHaveLength(1)
    expect(result.grants[0]).toMatchObject({
      id: 'g1',
      title: '750 Blue Essence 0', // not the client's placeholder
      min: 1,
      max: 1,
      options: [{ id: 'reward-0', quantity: 750, icon: 'data:image/png;base64,cG5n' }],
    })
  })

  it('lists missions that wait for a reward choice by group, and events with something to claim', async () => {
    const t = setup({
      missions: [
        { id: 'm1', status: 'COMPLETED', title: 'done', rewards: [] },
        {
          id: 'm2',
          status: 'SELECT_REWARDS',
          title: 'Pick',
          selectMaxGroupCount: 1,
          rewards: [
            { itemId: 'a', description: 'A', quantity: 1, rewardGroup: '0' },
            { itemId: 'b', description: 'B', quantity: 2, rewardGroup: '1' },
          ],
        },
      ],
      events: [
        { eventId: 'e1', eventInfo: { eventName: 'Old', unclaimedRewardCount: 0 } },
        { eventId: 'e2', eventInfo: { eventName: 'Worlds', unclaimedRewardCount: 4 } },
      ],
    })
    const result = await t.service.list()
    expect(result.missions).toHaveLength(1)
    expect(result.missions[0].groups.map((g) => g.id)).toEqual(['0', '1'])
    expect(result.events).toEqual([
      {
        id: 'e2',
        name: 'Worlds',
        count: 4,
        // only what waits (Unselected), from the bonus items
        rewards: [{ name: '750 Blue Essence', icon: 'data:image/png;base64,cG5n' }],
      },
    ])
  })

  it('keeps the parts that loaded when one fails, and fails only when all do', async () => {
    const t = setup({ grants: [grant('g1')], missions: new Error('x') })
    const part = await t.service.list()
    expect(part.ok).toBe(true)
    expect(part.failed).toEqual(['missions'])
    const all = setup({ grants: new Error('x'), missions: new Error('y'), events: new Error('z') })
    expect((await all.service.list()).ok).toBe(false)
  })

  it('does not fetch an icon outside the game-data assets', async () => {
    const t = setup({ grants: [grant('g1')] })
    t.replies['/lol-rewards/v1/grants'][0].rewardGroup.rewards[0].media.iconUrl = '/lol-chat/v1/me'
    const result = await t.service.list()
    expect(result.grants[0].options[0].icon).toBeNull()
    expect(t.lcu.getRaw).not.toHaveBeenCalled()
  })
})

describe('claiming', () => {
  it('waits for the client to drop a claimed grant before it answers', async () => {
    const t = setup({ grants: [grant('g1')] })
    let reads = 0
    // the client keeps listing the grant for a few reads after the claim, then drops it
    t.lcu.get.mockImplementation(async (path) => {
      if (path !== '/lol-rewards/v1/grants') return []
      return ++reads > 5 ? [grant('g1', 'FULFILLED')] : [grant('g1')]
    })
    const result = await t.service.claim({ kind: 'grant', items: [{ id: 'g1' }] })
    expect(result.results[0].ok).toBe(true)
    expect(reads).toBeGreaterThan(5) // it kept looking until the grant was gone
  })

  it('selects the only reward of a grant with the group id the client gave', async () => {
    const t = setup({ grants: [grant('g1')] })
    const result = await t.service.claim({ kind: 'grant', items: [{ id: 'g1' }] })
    expect(result).toEqual({ ok: true, results: [{ id: 'g1', ok: true }] })
    expect(t.lcu.post).toHaveBeenCalledWith('/lol-rewards/v1/grants/g1/select', {
      grantId: 'g1',
      rewardGroupId: 'group-1',
      selections: ['reward-0'],
    })
  })

  it('needs the player to choose when a grant offers more than it allows', async () => {
    const t = setup({ grants: [grant('g1', 'PENDING_SELECTION', 3, 1)] })
    const none = await t.service.claim({ kind: 'grant', items: [{ id: 'g1' }] })
    expect(none.results[0].ok).toBe(false)
    const wrong = await t.service.claim({ kind: 'grant', items: [{ id: 'g1', choices: ['nope'] }] })
    expect(wrong.results[0].ok).toBe(false)
    const two = await t.service.claim({
      kind: 'grant',
      items: [{ id: 'g1', choices: ['reward-0', 'reward-1'] }],
    })
    expect(two.results[0].ok).toBe(false)
    expect(t.lcu.post).not.toHaveBeenCalled()
    const ok = await t.service.claim({
      kind: 'grant',
      items: [{ id: 'g1', choices: ['reward-2'] }],
    })
    expect(ok.results[0].ok).toBe(true)
    expect(t.lcu.post.mock.calls[0][1].selections).toEqual(['reward-2'])
  })

  it('does not claim something that is no longer waiting, and reports a refusal per item', async () => {
    const t = setup({ grants: [grant('g1'), grant('g2')] })
    t.lcu.post.mockRejectedValueOnce(new Error('refused'))
    const result = await t.service.claim({
      kind: 'grant',
      items: [{ id: 'g1' }, { id: 'g2' }, { id: 'gone' }],
    })
    expect(result.results.map((r) => r.ok)).toEqual([false, true, false])
    expect(result.results[0].message).toBe('refused')
  })

  it('claims an event with its claim-all call, and a mission with its chosen group', async () => {
    const t = setup({
      events: [{ eventId: 'e2', eventInfo: { eventName: 'Worlds', unclaimedRewardCount: 4 } }],
      missions: [
        {
          id: 'm2',
          status: 'SELECT_REWARDS',
          title: 'Pick',
          rewards: [
            { itemId: 'a', rewardGroup: '0' },
            { itemId: 'b', rewardGroup: '1' },
          ],
        },
      ],
    })
    await t.service.claim({ kind: 'event', items: [{ id: 'e2' }] })
    expect(t.lcu.post).toHaveBeenCalledWith('/lol-event-hub/v1/events/e2/reward-track/claim-all')
    // an event that was cleared by claiming a reward elsewhere is not a failure
    const gone = await t.service.claim({ kind: 'event', items: [{ id: 'e9' }] })
    expect(gone.results[0].ok).toBe(true)
    await t.service.claim({ kind: 'mission', items: [{ id: 'm2', choices: ['1'] }] })
    expect(t.lcu.put).toHaveBeenCalledWith('/lol-missions/v1/player/m2', { rewardGroups: ['1'] })
  })

  it('refuses a malformed request without touching the client', async () => {
    const t = setup()
    for (const bad of [
      null,
      { kind: 'grant' },
      { kind: 'other', items: [{ id: 'a' }] },
      { kind: 'grant', items: [] },
      { kind: 'grant', items: [{ id: '../x' }] },
      { kind: 'grant', items: [{ id: 'a', choices: [1] }] },
    ]) {
      expect((await t.service.claim(bad)).ok).toBe(false)
    }
    expect(t.lcu.get).not.toHaveBeenCalled()
    expect(t.lcu.post).not.toHaveBeenCalled()
  })
})
