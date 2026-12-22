import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { LcuError } from '../lcu/client.js'
import { createChampSelectService, INACTIVE, parseChampSelect } from './champ-select-service.js'

// A champ select session as the client serves it (docs/lcu.md), trimmed to the fields the app
// reads; ids invented. Cell 3 is the player's.
const session = ({ queueId = 2400, championId = 26, phase = 'BAN_PICK', cell = 3 } = {}) => ({
  queueId,
  localPlayerCellId: cell,
  myTeam: [
    {
      cellId: 0,
      championId: 99,
      spell1Id: 4,
      spell2Id: 6,
      nameVisibilityType: 'VISIBLE',
      puuid: 'p-ally',
      gameName: 'Ally',
      tagLine: 'EUW',
      assignedPosition: 'top',
    },
    {
      cellId: 3,
      championId,
      spell1Id: 32,
      spell2Id: 4,
      nameVisibilityType: 'VISIBLE',
      puuid: 'p-me',
      gameName: 'Me',
      tagLine: 'EUW',
    },
    // a bot: shown, but with no name
    { cellId: 4, championId: 17, nameVisibilityType: 'VISIBLE', puuid: 'bot-guid', gameName: '' },
  ],
  // the other team: the client hides who they are (and leaks nothing else we would use)
  theirTeam: [
    {
      cellId: 5,
      championId: 0,
      nameVisibilityType: 'HIDDEN',
      puuid: 'leaked',
      gameName: 'Foe',
      tagLine: 'EUW',
    },
  ],
  timer: { phase, totalTimeInPhase: 25000 },
  benchEnabled: true,
})
const playersFor = (championId = 26) => [
  {
    cellId: 0,
    team: 'mine',
    kind: 'player',
    isMe: false,
    championId: 99,
    position: 'top',
    puuid: 'p-ally',
    gameName: 'Ally',
    tagLine: 'EUW',
  },
  {
    cellId: 3,
    team: 'mine',
    kind: 'player',
    isMe: true,
    championId: championId || null,
    position: null,
    puuid: 'p-me',
    gameName: 'Me',
    tagLine: 'EUW',
  },
  {
    cellId: 4,
    team: 'mine',
    kind: 'bot',
    isMe: false,
    championId: 17,
    position: null,
    puuid: null,
    gameName: null,
    tagLine: null,
  },
  {
    cellId: 5,
    team: 'theirs',
    kind: 'hidden',
    isMe: false,
    championId: null,
    position: null,
    puuid: null,
    gameName: null,
    tagLine: null,
  },
]
const MAYHEM = {
  active: true,
  queueId: 2400,
  mayhem: true,
  arena: false,
  championId: 26,
  phase: 'BAN_PICK',
  benchEnabled: true,
  bench: [],
  pickPending: false,
  choices: [],
  players: playersFor(),
}
const notFound = () => new LcuError('404', { code: 'HTTP', path: '/lol-champ-select', status: 404 })
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

function setup(initial = notFound()) {
  const emitter = new EventEmitter()
  let status = 'disconnected'
  const connection = {
    getStatus: () => status,
    onStatusChange: (fn) => (emitter.on('status', fn), () => emitter.off('status', fn)),
    onEvent: (fn) => (emitter.on('event', fn), () => emitter.off('event', fn)),
  }
  let reply = initial
  let subset = notFound()
  const lcu = {
    get: vi.fn(async (uri) => {
      const answer = uri.endsWith('/subset-champion-list') ? subset : reply
      if (answer instanceof Error) throw answer
      return answer
    }),
  }
  const service = createChampSelectService({ connection, lcu })
  const changes = []
  service.onChange((state) => changes.push(state))
  return {
    service,
    lcu,
    changes,
    reply: (next) => (reply = next),
    subset: (next) => (subset = next),
    setStatus(next) {
      status = next
      emitter.emit('status', next)
    },
    event: (uri, eventType, data) => emitter.emit('event', { uri, eventType, data }),
  }
}

describe('the champions on offer at the start', () => {
  const picking = (extra = {}) => ({
    ...session({ championId: 0 }),
    allowSubsetChampionPicks: true,
    actions: [[{ actorCellId: 3, type: 'pick', isInProgress: true, completed: false }]],
    ...extra,
  })

  it('knows the player has a champion to choose, from their own pick action', () => {
    expect(parseChampSelect(picking())?.pickPending).toBe(true)
    // someone else's pick, a finished pick, a mode without the offer: nothing to choose
    const other = [[{ actorCellId: 1, type: 'pick', isInProgress: true, completed: false }]]
    expect(parseChampSelect(picking({ actions: other }))?.pickPending).toBe(false)
    const done = [[{ actorCellId: 3, type: 'pick', isInProgress: false, completed: true }]]
    expect(parseChampSelect(picking({ actions: done }))?.pickPending).toBe(false)
    expect(parseChampSelect(picking({ allowSubsetChampionPicks: false }))?.pickPending).toBe(false)
  })

  it('reads the offered champions while the pick is pending, and drops them once chosen', async () => {
    const t = setup()
    t.setStatus('connected')
    t.reply(picking())
    t.subset([910, 887])
    t.event('/lol-champ-select/v1/session', 'Update', picking())
    await flush()
    await flush()
    expect(t.service.get().pickPending).toBe(true)
    expect(t.service.get().choices).toEqual([910, 887])
    // the player chooses: the offer is gone (the client answers 404 for it now)
    t.subset(notFound())
    t.event('/lol-champ-select/v1/session', 'Update', {
      ...picking(),
      actions: [[{ actorCellId: 3, type: 'pick', isInProgress: false, completed: true }]],
    })
    await flush()
    expect(t.service.get().pickPending).toBe(false)
    expect(t.service.get().choices).toEqual([])
  })

  it('asks again on the next update when the offer was not there yet', async () => {
    const t = setup()
    t.setStatus('connected')
    t.reply(picking())
    t.event('/lol-champ-select/v1/session', 'Update', picking()) // the list answers 404 for now
    await flush()
    expect(t.service.get().choices).toEqual([])
    t.subset([161, 3])
    t.event('/lol-champ-select/v1/session', 'Update', picking({ counter: 3 }))
    await flush()
    await flush()
    expect(t.service.get().choices).toEqual([161, 3])
  })
})

describe('parseChampSelect', () => {
  it('reads the bench: the champions on it, and whether the mode has one', () => {
    const state = parseChampSelect({
      ...session(),
      benchChampions: [{ championId: 103 }, { championId: 0 }, { championId: 51 }],
    })
    expect(state?.benchEnabled).toBe(true)
    expect(state?.bench).toEqual([103, 51]) // an empty slot is left out
    expect(parseChampSelect({ ...session(), benchEnabled: false })?.bench).toEqual([])
  })

  it('finds the player’s champion, and whether the queue is ARAM: Mayhem', () => {
    expect(parseChampSelect(session())).toEqual(MAYHEM)
    expect(parseChampSelect(session({ queueId: 3270 }))?.mayhem).toBe(true)
    // Another mode: active, but not Mayhem. The Classic variant has its own data.
    expect(parseChampSelect(session({ queueId: 450 }))).toMatchObject({
      active: true,
      mayhem: false,
    })
    expect(parseChampSelect(session({ queueId: 2450 }))?.mayhem).toBe(false)
    expect(parseChampSelect(session({ queueId: 1700 }))).toMatchObject({
      mayhem: false,
      arena: true,
    })
  })

  it('has no champion before one is assigned, or for a spectator, and rejects non-sessions', () => {
    expect(parseChampSelect(session({ championId: 0 }))?.championId).toBeNull()
    expect(parseChampSelect(session({ cell: -1 }))).toMatchObject({
      active: true,
      championId: null,
    })
    expect(parseChampSelect(session({ queueId: 0 }))?.queueId).toBeNull()
    for (const bad of [null, undefined, 'ChampSelect', {}, { myTeam: 'x' }, []]) {
      expect(parseChampSelect(bad)).toBeNull()
    }
  })
})

describe('champ select service', () => {
  it('reads a champ select that is already running when the client connects', async () => {
    const { service, setStatus, reply, changes } = setup()
    reply(session())
    setStatus('connected')
    await flush()
    expect(service.get()).toEqual(MAYHEM)
    expect(changes).toEqual([MAYHEM])
  })

  it('is inactive when there is no champ select (404), and says nothing', async () => {
    const { service, setStatus, changes } = setup(notFound())
    setStatus('connected')
    await flush()
    expect(service.get()).toEqual(INACTIVE)
    expect(changes).toEqual([])
  })

  it('follows the session: a bench swap changes the champion, repeats are not reported', () => {
    const { service, setStatus, event, changes } = setup()
    setStatus('connected')
    const uri = '/lol-champ-select/v1/session'
    event(uri, 'Create', session({ championId: 26 }))
    event(uri, 'Update', session({ championId: 26 }))
    event(uri, 'Update', session({ championId: 99, phase: 'FINALIZATION' }))
    expect(changes.map((s) => [s.championId, s.phase])).toEqual([
      [26, 'BAN_PICK'],
      [99, 'FINALIZATION'],
    ])
    // A dodge deletes the session; the next one starts afresh.
    event(uri, 'Delete', null)
    expect(service.get()).toEqual(INACTIVE)
    event(uri, 'Create', session({ championId: 51 }))
    expect(service.get()).toMatchObject({ active: true, championId: 51 })
  })

  it('ignores a payload that is not a session, and events while disconnected', () => {
    const { service, setStatus, event } = setup()
    event('/lol-champ-select/v1/session', 'Create', session())
    expect(service.get()).toEqual(INACTIVE) // not connected yet
    setStatus('connected')
    event('/lol-champ-select/v1/session', 'Update', session())
    event('/lol-champ-select/v1/session', 'Update', { oops: true })
    event('/lol-chat/v1/me', 'Update', session({ championId: 5 }))
    expect(service.get()).toEqual(MAYHEM)
  })

  it('uses the gameflow phase as a safety net: entering reads the session, leaving ends it', async () => {
    const { service, setStatus, event, reply, lcu } = setup()
    setStatus('connected')
    await flush()
    reply(session({ championId: 77 }))
    event('/lol-gameflow/v1/gameflow-phase', 'Update', 'ChampSelect')
    await flush()
    expect(service.get()).toMatchObject({ active: true, championId: 77 })
    expect(lcu.get).toHaveBeenCalledTimes(2)
    event('/lol-gameflow/v1/gameflow-phase', 'Update', 'GameStart')
    expect(service.get()).toEqual(INACTIVE)
    event('/lol-gameflow/v1/gameflow-phase', 'Update', 'ChampSelect')
    await flush()
    event('/lol-gameflow/v1/gameflow-phase', 'Delete', null)
    expect(service.get()).toEqual(INACTIVE)
  })

  it('clears on disconnect and drops a read that finishes after it', async () => {
    const { service, setStatus, lcu } = setup()
    let finish
    lcu.get.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
    setStatus('connected') // starts a read that has not finished
    setStatus('disconnected')
    finish(session())
    await flush()
    expect(service.get()).toEqual(INACTIVE)

    setStatus('connected')
    lcu.get.mockResolvedValueOnce(session())
    setStatus('connected')
    await flush()
    expect(service.get()).toEqual(MAYHEM)
    setStatus('disconnected')
    expect(service.get()).toEqual(INACTIVE)
  })

  it('keeps its state when a read fails for another reason than 404', async () => {
    const { service, setStatus, event, reply } = setup()
    setStatus('connected')
    event('/lol-champ-select/v1/session', 'Create', session())
    reply(new LcuError('boom', { code: 'NETWORK', path: '/x' }))
    event('/lol-gameflow/v1/gameflow-phase', 'Update', 'ChampSelect')
    await flush()
    expect(service.get()).toEqual(MAYHEM)
  })
})
