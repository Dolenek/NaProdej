import { Component, createRef } from 'react'
import type { GameView } from '../game/engine'
import { playSound, silence } from './sound'
import { tableEvents } from './tableEvents'
import './effects.css'

interface Props {
  game: GameView
  seat: number
  paused: boolean
}

interface Snapshot {
  events: ReturnType<typeof tableEvents>
  motion: boolean
  origin?: DOMRect
}

const impact = 150

function strike(gavel: SVGSVGElement, origin?: DOMRect) {
  const rect = gavel.getBoundingClientRect()
  if (!rect.width) return
  const start = origin
    ? `translate(${origin.x - rect.x + (origin.width - rect.width) / 2}px, ${origin.y - rect.y + (origin.height - rect.height) / 2}px) scale(${origin.width / rect.width})`
    : 'none'
  if (origin) {
    gavel.nextElementSibling?.animate(
      [{ opacity: 0 }, { opacity: 0, offset: 0.46 }, { opacity: 1 }],
      { duration: 230 },
    )
  }
  gavel.animate(
    [
      { transform: start },
      { offset: 0.26, transform: 'translateY(-3px) scale(1.13)' },
      { offset: 0.3, transform: 'translateY(3px) scale(1.1, 0.94)' },
      { offset: 0.38, transform: 'translateY(-1px) scale(1.05)' },
      { transform: 'none' },
    ],
    { duration: 500 },
  )
  gavel
    .querySelector('.gavel-swing')
    ?.animate(
      [
        { transform: 'rotate(0)' },
        { offset: 0.15, transform: 'rotate(17deg)', easing: 'ease-in' },
        { offset: 0.3, transform: 'rotate(-17deg)', easing: 'ease-out' },
        { offset: 0.38, transform: 'rotate(-7deg)', easing: 'ease-in' },
        { offset: 0.464, transform: 'rotate(-17deg)', easing: 'ease-out' },
        { offset: 0.82, transform: 'rotate(2deg)' },
        { transform: 'rotate(0)' },
      ],
      { duration: 500 },
    )
  gavel.querySelector('.gavel-rays')?.animate(
    [
      { opacity: 1, transform: 'scale(0.45)' },
      { opacity: 1, transform: 'scale(1.15)' },
      { opacity: 0, transform: 'scale(1.4)' },
    ],
    { delay: impact, duration: 220 },
  )
}

// React removes the bidding controls during the same commit that changes
// the seat status. Capture geometry while the old controls are still present.
export class TableEffects extends Component<Props, object, Snapshot | null> {
  private layer = createRef<HTMLDivElement>()

  getSnapshotBeforeUpdate(previous: Props): Snapshot | null {
    const { game, paused, seat } = this.props
    if (paused || previous.paused || previous.game === game || document.hidden) return null
    const events = tableEvents(previous.game, game, seat)
    const motion =
      !matchMedia('(prefers-reduced-motion: reduce)').matches && !!Element.prototype.animate
    const board = this.layer.current?.parentElement
    const origin =
      motion && events.bidder === seat
        ? board?.querySelector('.bid-controls .auction-gavel')?.getBoundingClientRect()
        : undefined
    return { events, motion, origin }
  }

  componentDidUpdate(_previous: Props, _state: object, snapshot?: Snapshot | null) {
    if (!snapshot) return
    const { events, motion, origin } = snapshot
    const { seat } = this.props
    const board = this.layer.current!.parentElement!
    if (events.bidder !== null) {
      const local = events.bidder === seat
      const gavel = board.parentElement?.querySelector<SVGSVGElement>(
        local ? '.waiting-action .auction-gavel' : '.phase-title .auction-gavel',
      )
      if (motion && gavel) strike(gavel, origin)
      const delay = motion ? impact : 0
      playSound('gavel', delay, local ? 1 : 0.48)
      if (motion) {
        const bid = board.querySelector(`.seat[data-seat="${events.bidder}"] .seat-status`)
        bid?.animate(
          [
            { transform: 'scale(1)' },
            { transform: 'scale(1.18)', color: '#ffc542' },
            { transform: 'scale(1)' },
          ],
          { delay, duration: 360 },
        )
      }
    }
    if (events.myTurn) playSound('turn', events.dealt ? 100 : 310)
    if (events.dealt || events.deliveries.length) playSound('slide')
    if (events.locked) playSound('lock')
    if (events.sold) playSound('land', 240)
    if (events.finished) playSound('finish')
  }

  componentWillUnmount() {
    silence()
  }

  render() {
    return <div ref={this.layer} className="table-effects" aria-hidden="true" inert />
  }
}
