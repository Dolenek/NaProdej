import { minimumBid, rules } from './engine'
import type { GameView, Move } from './engine'

/** Uses the same information as the human who would occupy this seat. */
export function chooseMove(view: GameView, seat: number, random = Math.random): Move | null {
  const { phase, self, players, market, mode, round } = view
  if (view.between || phase === 'finished') return null

  const low = market[0]
  const high = market[market.length - 1]
  if (phase === 'sell') {
    if (!self.hand.length || self.chosen !== null) return null
    // A wide spread rewards strong houses. If only one check is bad,
    // a middle house is often enough to avoid it.
    const mean = market.reduce((a, b) => a + b, 0) / market.length
    const competition = (high - mean) / Math.max(1, high - low)
    const value = (high - low) / 15
    const percentile = value * (0.66 + competition * 0.62) + (random() - 0.5) * 0.34
    const index = Math.round(Math.max(0, Math.min(1, percentile)) * (self.hand.length - 1))
    return { kind: 'sell', home: self.hand[index] }
  }

  if (view.turn !== seat) return null
  const next = minimumBid(players)
  if (next > self.cash) return { kind: 'pass' }
  const left = rules(players.length, mode).rounds - round + 1
  const walkAwayEmpty = mode === 'shortage' && players.every((p) => p.award === null)
  const risk = walkAwayEmpty ? Math.max(0.65, high / 30) : (high - low) / 30
  const quality = high / 30
  const budget = Math.min(5, self.cash / left)
  const value = budget * (0.15 + 1.6 * risk + 0.65 * quality)
  // Previous bids are only partly recoverable. Keep some money for later rounds.
  const ceiling = Math.min(
    self.cash,
    Math.round(value * (0.72 + random() * 0.55) + (walkAwayEmpty ? 0 : players[seat].bid * 0.24)),
  )
  if (next > ceiling) return { kind: 'pass' }
  return { kind: 'bid', amount: Math.min(ceiling, next + (random() < 0.17 ? 1 : 0)) }
}
