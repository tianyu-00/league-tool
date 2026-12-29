import { Fragment, useEffect, useState } from 'react'
import { cardCentres } from '@shared/vision/geometry.js'
import { augmentTierLabel, comboTag, percent } from '@/lib/mayhem.js'

/**
 * @typedef {import('../../../main/services/overlay-service.js').OverlayState} OverlayState
 * @typedef {import('../../../main/services/overlay-service.js').OverlayCard} OverlayCard
 * @typedef {import('../../../main/services/overlay-service.js').OverlayCombo} OverlayCombo
 */

const DESIGN_HEIGHT = 1440

/** @returns {OverlayState | null} */
function useOverlayState() {
  const [state, setState] = useState(/** @type {OverlayState | null} */ (null))
  useEffect(() => {
    let active = true
    let pushed = false
    const unsubscribe = window.overlayApi.onChange((next) => {
      pushed = true
      setState(/** @type {OverlayState} */ (next))
    })
    window.overlayApi.getState().then((current) => {
      if (active && !pushed) setState(/** @type {OverlayState} */ (current))
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])
  return state
}

/** @typedef {import('../../../main/services/item-advice-service.js').AdviceState} AdviceState */

/** @returns {AdviceState | null} The item advice, kept current. */
function useAdviceState() {
  const [state, setState] = useState(/** @type {AdviceState | null} */ (null))
  useEffect(() => {
    let active = true
    let pushed = false
    const unsubscribe = window.overlayApi.onAdviceChange((next) => {
      pushed = true
      setState(/** @type {AdviceState} */ (next))
    })
    window.overlayApi.getAdvice().then((current) => {
      if (active && !pushed) setState(/** @type {AdviceState} */ (current))
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])
  return state
}

/** The window's size, so the 1440 px design can be scaled to it. */
function useWindowSize() {
  const [size, setSize] = useState({ width: window.innerWidth, height: window.innerHeight })
  useEffect(() => {
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return size
}

/** How a combo tag is coloured: green for the good ones, yellow for fun, red for warnings. */
const chipClass = (/** @type {string | null} */ tag) =>
  tag === 'god' || tag === 'strong'
    ? 'good'
    : tag === 'blackTech' || tag === 'entertainment'
      ? 'fun'
      : tag === 'trap' || tag === 'bug'
        ? 'bad'
        : ''

/**
 * What shows over the game while an augment choice is on screen: a box above each offered card
 * (name, tier and pick rate for the champion) and a panel of the combos those augments are part
 * of. It is click-through and shows nothing the rest of the time.
 */
export default function OverlayApp() {
  const overlay = useOverlayState()
  const advice = useAdviceState()
  const { width, height } = useWindowSize()
  const state = overlay?.visible ? overlay : null
  if (!state && !advice?.visible) return null

  // Everything is laid out for 1440 px of height, then scaled to the window.
  const scale = height / DESIGN_HEIGHT
  const stageWidth = width / scale
  const centres = state
    ? cardCentres(
        stageWidth,
        DESIGN_HEIGHT,
        state.cards.length,
        state.game === 'arena' ? 'arena' : 'mayhem',
      )
    : []

  return (
    <div
      className="stage"
      style={{ width: stageWidth, height: DESIGN_HEIGHT, transform: `scale(${scale})` }}
    >
      {state?.cards.map((card, i) => (
        <CardBox
          key={i}
          card={card}
          championName={state.championName}
          source={state.source}
          game={state.game}
          left={centres[i] - 212}
        />
      ))}
      {state && state.combos.length > 0 && <ComboPanel state={state} />}
      {advice?.visible && <AdvicePanel advice={advice} />}
    </div>
  )
}

/**
 * The items the AI suggests to consider, at the right of the screen: icon, name, a short reason
 * and the price, with the enemy summary and the player's gold on top and the model's short read of
 * the game under the items.
 *
 * @param {{ advice: AdviceState }} props
 */
function AdvicePanel({ advice }) {
  return (
    <div className="advice-panel">
      <div className="advice-head">
        <b>{advice.labels.title}</b>
        <span>
          {advice.summary && `${advice.summary} · `}
          {advice.labels.gold} {advice.gold}
        </span>
      </div>
      {advice.items.map((item) => (
        <div key={item.id} className="advice-row">
          <img src={`lcu-asset://item/${item.id}`} alt="" />
          <div className="advice-text">
            <div className="advice-name">{item.name}</div>
            <div className="advice-reason">{item.reason}</div>
          </div>
          <div className="advice-price">{item.price}g</div>
        </div>
      ))}
      {advice.note && <p className="advice-note">{advice.note}</p>}
    </div>
  )
}

/** @param {{ card: OverlayCard, championName: string, source?: string, game?: string, left: number }} props */
function CardBox({ card, championName, source, game, left }) {
  return (
    <div className={`card-box${card.inCombo ? ' in-combo' : ''}`} style={{ left }}>
      {card.augmentId === null ? (
        <p className="card-unknown">Could not read this card</p>
      ) : (
        <>
          <div className="card-top">
            <span className="card-name">{card.name}</span>
            {card.tier !== null && (
              <span className="card-tier">
                {card.tierLabel ?? (card.tier === 0 ? 'OP' : `Tier ${augmentTierLabel(card.tier)}`)}
              </span>
            )}
            <span className="card-champion">{card.overall ? 'Overall' : championName}</span>
          </div>
          <p className="card-stats">
            {card.pickRate === null ? (
              // arammayhem.com's page ranks only the top six augments of each rarity, OP.GG's
              // Arena page the top fifteen.
              game === 'arena' ? (
                card.item ? (
                  'Not among this champion’s usual items'
                ) : (
                  'Not in the top 15 for this champion'
                )
              ) : source === 'arammayhem' ? (
                'Not in the site’s top 6 for this champion'
              ) : (
                'No stats for this champion'
              )
            ) : (
              <>
                Pick rate <b>{percent(card.pickRate)}</b>
                {card.winRate != null && (
                  <>
                    {' · '}Win rate <b>{percent(card.winRate)}</b>
                  </>
                )}
                {card.avgPlace != null && (
                  <>
                    {' · '}Place <b>{card.avgPlace.toFixed(2)}</b>
                  </>
                )}
                {card.score !== null && (
                  <>
                    {' · '}Performance <b>{card.score}</b>
                  </>
                )}
              </>
            )}
          </p>
        </>
      )}
    </div>
  )
}

/** @param {{ state: Extract<OverlayState, { visible: true }> }} props */
function ComboPanel({ state }) {
  return (
    <div className="combo-panel">
      <h3 className="combo-title">
        Combos in this offer
        <span>{state.championName} · gold = on offer now</span>
      </h3>
      {state.combos.map((combo, i) => (
        <div key={i} className="combo-row">
          <span className={`chip ${chipClass(combo.tag)}`}>
            {combo.tag ? comboTag(combo.tag).label : 'Combo'}
          </span>
          <span className="combo-text">
            <span className="combo-parts">
              {combo.parts.map((part, n) => (
                <Fragment key={part.id}>
                  {n > 0 && <span className="plus">+</span>}
                  <span className={part.offered ? 'on' : ''}>{part.name}</span>
                </Fragment>
              ))}
            </span>
            {combo.note && <span className="combo-note">{combo.note}</span>}
          </span>
        </div>
      ))}
      {state.hiddenCombos > 0 && (
        <p className={`combo-more${state.hiddenTrap ? ' bad' : ''}`}>
          +{state.hiddenCombos} more{state.hiddenTrap ? ', including a trap' : ''}
        </p>
      )}
    </div>
  )
}
