import { describe, expect, it } from 'vitest'
import { advance, deal, play, viewFor } from '../src/game/engine'
import { renderSound } from '../src/ui/samples'
import { tableEvents } from '../src/ui/tableEvents'

describe('feedback from confirmed private views', () => {
  it('only strikes on a successful raise, without replay on a state refresh', () => {
    const game = deal(3, 'classic', () => 0)
    const start = viewFor(game, 1)
    expect(play(game, 0, { kind: 'bid', amount: 0 })).toBe(false)
    expect(tableEvents(start, viewFor(game, 1), 1).bidder).toBeNull()
    play(game, 0, { kind: 'bid', amount: 4 })
    const bid = viewFor(game, 1)
    expect(tableEvents(start, bid, 1)).toMatchObject({ bidder: 0, myTurn: true, deliveries: [] })
    expect(tableEvents(bid, viewFor(game, 1), 1)).toMatchObject({ bidder: null, myTurn: false })
  })

  it.each(['classic', 'shortage'] as const)('awards each real card once in %s', (mode) => {
    const game = deal(3, mode, () => 0)
    const [low, high] = game.market.slice(-2)
    const lowest = game.market[0]
    play(game, 0, { kind: 'bid', amount: 1 })
    const opening = viewFor(game, 0)
    play(game, 1, { kind: 'pass' })
    const duel = viewFor(game, 0)
    expect(tableEvents(opening, duel, 0).deliveries).toEqual(
      mode === 'shortage' ? [] : [{ seat: 1, home: lowest, winner: false }],
    )
    play(game, 2, { kind: 'pass' })
    const reveal = viewFor(game, 0)
    expect(tableEvents(duel, reveal, 0).deliveries).toEqual([
      { seat: 2, home: low, winner: false },
      { seat: 0, home: high, winner: true },
    ])
    expect(tableEvents(reveal, viewFor(game, 0), 0).deliveries).toEqual([])
    advance(game)
    expect(tableEvents(reveal, viewFor(game, 0), 0)).toMatchObject({
      deliveries: [],
      bidder: null,
      dealt: true,
      myTurn: true,
    })
  })

  it('locks only my card, including if I am the last one to confirm', () => {
    const game = deal(3, 'classic')
    game.homes = []
    game.players.forEach((p, seat) => {
      p.hand = [seat + 1]
    })
    game.between = true
    advance(game)
    const start = viewFor(game, 0)
    play(game, 0, { kind: 'sell', home: 1 })
    const mine = viewFor(game, 0)
    expect(tableEvents(start, mine, 0)).toMatchObject({ locked: true, sold: false })
    play(game, 1, { kind: 'sell', home: 2 })
    const theirs = viewFor(game, 0)
    expect(tableEvents(mine, theirs, 0)).toMatchObject({ locked: false, sold: false })
    const last = viewFor(game, 2)
    play(game, 2, { kind: 'sell', home: 3 })
    const reveal = viewFor(game, 0)
    expect(tableEvents(theirs, reveal, 0)).toMatchObject({ locked: false, sold: true })
    expect(tableEvents(last, viewFor(game, 2), 2)).toMatchObject({ locked: true, sold: true })
    advance(game)
    expect(tableEvents(reveal, viewFor(game, 0), 0)).toMatchObject({ finished: true, sold: false })
  })
})

describe('original effects', () => {
  it.each([44100, 48000])('renders short, finite, unclipped effects at %i Hz', (rate) => {
    for (const kind of ['gavel', 'slide', 'land', 'lock', 'turn', 'win', 'finish'] as const) {
      const samples = renderSound(kind, rate)
      const peak = samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0)
      expect(peak).toBeGreaterThan(0.05)
      expect(peak).toBeLessThan(0.7)
      expect(samples.length).toBeLessThan(rate)
      expect(samples[0]).toBe(0)
      expect(samples.at(-1)).toBeCloseTo(0)
    }
  })
})
