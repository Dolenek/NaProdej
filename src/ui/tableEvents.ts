import type { GameView } from '../game/engine'

// Only confirmed, visible changes can produce effects. No countdown ticks,
// transport acknowledgements or local button presses count as a move.
export function tableEvents(before: GameView, after: GameView, me: number) {
  const auction = after.phase === 'buy'
  const newRound = before.phase !== after.phase || before.round !== after.round
  const inRound = !newRound && !before.between
  const bidder =
    inRound && auction && after.players[before.turn].bid > before.players[before.turn].bid
      ? before.turn
      : null
  const deliveries =
    inRound && auction
      ? after.players
          .flatMap(({ award }, seat) =>
            award && before.players[seat].award === null
              ? [{ home: award, seat, winner: after.between && seat === after.turn }]
              : [],
          )
          .sort((a, b) => a.home - b.home)
      : []
  const locked =
    inRound &&
    after.phase === 'sell' &&
    before.self.chosen === null &&
    before.self.hand.length > 0 &&
    (after.self.chosen !== null || after.between)
  return {
    bidder,
    deliveries,
    locked,
    myTurn: auction && !after.between && after.turn === me && (newRound || before.turn !== me),
    dealt: newRound && !after.between && after.phase !== 'finished',
    sold: after.phase === 'sell' && after.between && (newRound || !before.between),
    finished: after.phase === 'finished' && before.phase !== 'finished',
  }
}
