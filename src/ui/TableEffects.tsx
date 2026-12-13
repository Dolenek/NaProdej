import { Component, createRef } from 'react'
import type { GameView } from '../game/engine'
import { playSound, silence } from './sound'
import { flyCard, liftCard } from './cardFlights'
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
  cards: ReturnType<typeof liftCard>[]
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

// React removes the bidding controls and dealt cards during the same commit
// that changes the seats. Capture geometry while the old table is still present.
export class TableEffects extends Component<Props, object, Snapshot | null> {
  private layer = createRef<HTMLDivElement>()
  private flights = new Set<Animation>()

  private clearFlights = () => {
    for (const animation of this.flights) animation.cancel()
    this.flights.clear()
    this.layer.current?.replaceChildren()
  }

  componentDidMount() {
    window.addEventListener('resize', this.clearFlights)
  }

  getSnapshotBeforeUpdate(previous: Props): Snapshot | null {
    const { game, paused, seat } = this.props
    if (paused || previous.paused || previous.game === game || document.hidden) return null
    const events = tableEvents(previous.game, game, seat)
    const motion =
      !matchMedia('(prefers-reduced-motion: reduce)').matches && !!Element.prototype.animate
    const board = this.layer.current!.parentElement!
    const origin =
      motion && events.bidder === seat
        ? board.querySelector('.bid-controls .auction-gavel')?.getBoundingClientRect()
        : undefined
    const cards = motion ? events.deliveries.map(({ home }) => liftCard(board, home)) : []
    return { events, motion, origin, cards }
  }

  componentDidUpdate(previous: Props, _state: object, snapshot?: Snapshot | null) {
    const { game, paused, seat } = this.props
    if (paused || game.round !== previous.game.round || game.phase !== previous.game.phase) {
      this.clearFlights()
      silence()
    }
    if (!snapshot) return
    const { events, motion, origin, cards } = snapshot
    const layer = this.layer.current!
    const board = layer.parentElement!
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
    events.deliveries.forEach((delivery, index) => {
      const { seat: to, winner } = delivery
      const mine = to === seat
      const target = board.querySelector<HTMLElement>(`.seat[data-seat="${to}"]`)
      const card = cards[index]
      const delay = motion ? index * 190 : index * 90
      const duration = motion && card ? (winner ? 640 : 530) : 0
      if (card && target) {
        for (const animation of flyCard(layer, card, target, winner, delay, duration)) {
          this.flights.add(animation)
          const remove = () => this.flights.delete(animation)
          animation.finished.then(remove, remove)
        }
      }
      if (duration) playSound('slide', delay, mine ? 1 : 0.6)
      const landing = delay + duration * 0.87
      playSound('land', landing, mine ? 1 : 0.6)
      if (winner && mine) playSound('win', landing + 40)
    })
    if (events.myTurn) playSound('turn', events.dealt ? 100 : 310)
    if (events.dealt) playSound('slide')
    if (events.locked) playSound('lock')
    if (events.sold) playSound('land', motion ? 490 : 110)
    if (events.finished) playSound('finish')
  }

  componentWillUnmount() {
    window.removeEventListener('resize', this.clearFlights)
    this.clearFlights()
    silence()
  }

  render() {
    return <div ref={this.layer} className="table-effects" aria-hidden="true" inert />
  }
}
