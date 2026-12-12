import { describe, it, expect } from 'vitest'
import {
  advance,
  auctionExit,
  checkDeck,
  deal,
  minimumBid,
  play,
  rules,
  scores,
  viewFor,
} from '../src/game/engine'
import type { Game, Move } from '../src/game/engine'

function accept(game: Game, seat: number, move: Move) {
  expect(play(game, seat, move)).toBe(true)
}

function selling(hands: number[][], checks: number[]) {
  const g = deal(hands.length, 'shortage')
  g.homes = []
  g.players.forEach((p, i) => {
    p.hand = hands[i]
  })
  g.between = true
  g.checks = checks
  advance(g)
  return g
}

describe('TLAMA 2023 • setup', () => {
  it.each([
    [3, 28, 10, 10],
    [4, 21, 7, 10],
    [5, 16, 6, 7],
    [6, 14, 5, 6],
  ])('%i seats', (n, cash, regular, short) => {
    for (const mode of ['classic', 'shortage'] as const) {
      const g = deal(n, mode)
      const config = rules(n, mode)
      expect(config.rounds).toEqual(mode === 'classic' ? regular : short)
      expect(g.players.every((p) => p.cash === cash)).toBe(true)
      expect(new Set([...g.homes, ...g.market]).size).toBe(30 - config.removed)
      expect(g.checks.length).toBe(config.perRound * config.rounds)
      expect(g.market.length).toBe(mode === 'classic' ? n : n - 1)
      expect(g.market).toEqual([...g.market].sort((a, b) => a - b))
    }
  })
  it('uses the specified checks and seat count', () => {
    expect(checkDeck).toEqual([
      0,
      0,
      ...Array.from({ length: 14 }, (_, i) => [i + 2, i + 2]).flat(),
    ])
    for (const n of [2, 3.5, 7]) expect(() => deal(n, 'classic')).toThrow()
  })
})

describe('auction', () => {
  it('replays the printed auction, including a raise and rounding down the refund', () => {
    const g = deal(3, 'classic')
    g.market = [8, 20, 28]
    g.turn = 0
    for (const [seat, amount] of [
      [0, 1],
      [1, 2],
      [2, 5],
      [0, 6],
    ])
      accept(g, seat, { kind: 'bid', amount })
    accept(g, 1, { kind: 'pass' })
    accept(g, 2, { kind: 'pass' })
    expect(g.players.map((p) => p.hand)).toEqual([[28], [8], [20]])
    expect(g.players.map((p) => p.cash)).toEqual([22, 27, 25])
    expect(g.between).toBe(true)
    expect(play(g, 0, { kind: 'pass' })).toBe(false)
    expect(advance(g)).toBe(true)
    expect(g.turn).toBe(0)
    expect(g.round).toBe(2)
    expect(minimumBid(g.players)).toBe(1)
    expect(advance(g)).toBe(false)
  })

  it('preserves state after invalid input, passed seats and wrong turns', () => {
    const g = deal(4, 'classic')
    g.turn = 0
    const before = structuredClone(g)
    for (const amount of [0, -1, 22, NaN, Infinity, 1.5])
      expect(play(g, 0, { kind: 'bid', amount })).toBe(false)
    expect(play(g, 0, { kind: 'sell', home: 3 })).toBe(false)
    expect(play(g, 1, { kind: 'pass' })).toBe(false)
    expect(play(g, 4, { kind: 'pass' })).toBe(false)
    expect(g).toEqual(before)
    accept(g, 0, { kind: 'bid', amount: 3 })
    expect(play(g, 1, { kind: 'bid', amount: 3 })).toBe(false)
    accept(g, 1, { kind: 'pass' })
    accept(g, 2, { kind: 'bid', amount: 4 })
    accept(g, 3, { kind: 'pass' })
    accept(g, 0, { kind: 'bid', amount: 5 })
    expect(g.turn).toBe(2)
    expect(play(g, 1, { kind: 'bid', amount: 6 })).toBe(false)
  })

  it('allows immediate passes, even with no money and no bids', () => {
    const g = deal(3, 'classic')
    g.players.forEach((p) => {
      p.cash = 0
    })
    expect(play(g, g.turn, { kind: 'bid', amount: 1 })).toBe(false)
    for (let i = 0; i < 2; i++) accept(g, g.turn, { kind: 'pass' })
    expect(g.players.every((p) => p.cash === 0 && p.hand.length === 1)).toBe(true)
  })

  it('fully refunds only the first withdrawal in shortage mode', () => {
    const g = deal(3, 'shortage')
    g.turn = 0
    const lowest = g.market[0]
    for (const seat of [0, 1, 2]) accept(g, seat, { kind: 'bid', amount: seat + 2 })
    expect(auctionExit(viewFor(g, 0), 0)).toEqual({ home: 0, cost: 0, refund: 2 })
    accept(g, 0, { kind: 'pass' })
    expect(g.market).toHaveLength(2)
    expect(g.players[0].award).toBe(0)
    expect(auctionExit(viewFor(g, 1), 1)).toEqual({ home: lowest, cost: 2, refund: 1 })
    accept(g, 1, { kind: 'pass' })
    expect(g.players.map((p) => p.cash)).toEqual([28, 26, 24])
    expect(g.players.map((p) => p.hand.length)).toEqual([0, 1, 1])
    expect(g.turn).toBe(2)
  })
})

describe('selling and scoring', () => {
  it('pays by property rank for all 720 confirmation orders at a full table', () => {
    const houses = [12, 27, 8, 30, 2, 19]
    const game = selling(
      houses.map((home) => [home]),
      [14, 0, 3, 5, 14, 0],
    )
    let orders = 0
    function confirm(g: Game, remaining: number[]) {
      if (remaining.length === 0) {
        expect(g.between).toBe(true)
        expect(g.players.map((p) => p.checks)).toEqual([[3], [14], [0], [14], [0], [5]])
        expect(g.history).toHaveLength(1)
        orders++
        return
      }
      for (const seat of remaining) {
        const branch = structuredClone(g)
        accept(branch, seat, { kind: 'sell', home: houses[seat] })
        if (remaining.length > 1) {
          expect(branch.history).toHaveLength(0)
          expect(branch.players.every((p) => p.checks.length === 0)).toBe(true)
        }
        confirm(
          branch,
          remaining.filter((s) => s !== seat),
        )
      }
    }
    confirm(
      game,
      houses.map((_, seat) => seat),
    )
    expect(orders).toBe(720)
  })

  it('hides decks, cash, hands and pending choices, then reveals together', () => {
    const g = selling([[28], [20], [8]], [0, 12, 13])
    expect(play(g, 1, { kind: 'sell', home: 28 })).toBe(false)
    accept(g, 1, { kind: 'sell', home: 20 })
    const view = viewFor(g, 0)
    expect(view).not.toHaveProperty('homes')
    expect(view).not.toHaveProperty('checks')
    expect(view.players[1]).toEqual({ bid: 0, count: 1, ready: true, award: null })
    expect(view.history).toHaveLength(0)
    expect(viewFor(g, 1).self.chosen).toBe(20)
    expect(play(g, 1, { kind: 'sell', home: 20 })).toBe(false)
    accept(g, 0, { kind: 'sell', home: 28 })
    expect(g.players.flatMap((p) => p.checks)).toEqual([])
    accept(g, 2, { kind: 'sell', home: 8 })
    expect(g.players.map((p) => p.checks)).toEqual([[13], [12], [0]])
    expect(viewFor(g, 2).history[0].trades.map((t) => t.amount)).toEqual([0, 12, 13])
    expect(viewFor(g, 2).standings).toBeNull()
    advance(g)
    expect(g.phase).toBe('finished')
    expect(viewFor(g, 2).standings?.[0].seat).toBe(0)
    expect(play(g, 0, { kind: 'pass' })).toBe(false)
  })

  it('excludes empty hands and gives the remaining checks to the last seller', () => {
    const g = selling([[28, 11, 5], [20], []], [12, 12, 0, 9])
    expect(g.market).toEqual([12, 12])
    expect(play(g, 2, { kind: 'sell', home: 8 })).toBe(false)
    accept(g, 1, { kind: 'sell', home: 20 })
    accept(g, 0, { kind: 'sell', home: 28 })
    advance(g)
    expect(g.players[0].checks).toEqual([12, 0, 9])
    expect(g.players[0].hand).toEqual([])
    expect(g.history.at(-1)?.automatic).toBe(true)
    advance(g)
    expect(g.phase).toBe('finished')
  })

  it('breaks ties with bills, then shares ranks', () => {
    const g = deal(3, 'classic')
    g.players.forEach((p, i) => {
      p.cash = i === 0 ? 2 : 3
      p.checks = [10 - p.cash]
    })
    expect(scores(g).map((s) => [s.seat, s.rank])).toEqual([
      [1, 1],
      [2, 1],
      [0, 3],
    ])
  })
})
