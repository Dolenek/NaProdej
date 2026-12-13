// The market can change from two rows to one as a house is taken. Keep a
// visual copy at the old coordinates and measure its destination after layout.
export function liftCard(board: HTMLElement, home: number) {
  const source = board.querySelector<HTMLElement>(`.market.homes [data-home="${home}"]`)
  if (!source) return
  const rect = source.getBoundingClientRect()
  if (!rect.width) return
  const card = source.cloneNode(true) as HTMLElement
  delete card.dataset.home
  card.dataset.rank = String(home)
  card.classList.add('in-flight')
  Object.assign(card.style, {
    left: rect.left + 'px',
    top: rect.top + 'px',
    width: rect.width + 'px',
    height: rect.height + 'px',
  })
  return { card, rect }
}

type LiftedCard = NonNullable<ReturnType<typeof liftCard>>

export function flyCard(
  layer: HTMLElement,
  { card, rect }: LiftedCard,
  recipient: HTMLElement,
  winner: boolean,
  delay: number,
  duration: number,
) {
  const icon = recipient.querySelector('.seat-status svg') ?? recipient
  const target = icon.getBoundingClientRect()
  const dx = target.x + target.width / 2 - (rect.x + rect.width / 2)
  const dy = target.y + target.height / 2 - (rect.y + rect.height / 2)
  const arc = Math.min(42, Math.abs(dy) * 0.15)
  const tilt = dx > 0 ? 9 : -9
  const endScale = Math.min(0.35, 22 / rect.width)
  const pose = (x: number, y: number, angle: number, scale: number) =>
    `translate(${x}px, ${y}px) rotate(${angle}deg) scale(${scale})`

  card.dataset.toSeat = recipient.dataset.seat
  card.classList.toggle('winning-card', winner)
  layer.append(card)
  const flight = card.animate(
    [
      { transform: pose(0, 0, 0, 1), opacity: 1, easing: 'ease-out' },
      { offset: 0.16, transform: pose(0, -arc * 0.32, -tilt * 0.46, 1.045), easing: 'ease-in' },
      { offset: 0.53, transform: pose(dx * 0.52, dy * 0.5 - arc, tilt, 0.72) },
      { offset: 0.87, transform: pose(dx * 0.98, dy * 0.98, -tilt * 0.6, endScale), opacity: 1 },
      { transform: pose(dx, dy, 0, endScale * 0.6), opacity: 0 },
    ],
    { duration, delay, fill: 'both' },
  )
  flight.onfinish = flight.oncancel = () => card.remove()

  const landing = delay + duration * 0.83
  const pulse = recipient.animate(
    [
      { boxShadow: '0 0 0 0 #ffc54200' },
      { offset: 0.34, boxShadow: '0 0 0 3px #ffd364, 0 0 22px #ffc54296' },
      { boxShadow: '0 0 0 6px #ffc54200' },
    ],
    { delay: landing, duration: 460 },
  )
  const pop = icon.animate(
    [
      { transform: 'scale(1)' },
      { transform: 'scale(1.48) rotate(-8deg)' },
      { transform: 'scale(1)' },
    ],
    { delay: landing, duration: 330 },
  )
  return [flight, pulse, pop]
}
