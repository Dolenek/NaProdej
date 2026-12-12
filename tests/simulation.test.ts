import { describe, expect, it } from 'vitest'
import { chooseMove } from '../src/game/bot'
import { advance, deal, play, rules, scores, viewFor } from '../src/game/engine'
import type { Mode } from '../src/game/engine'

function seeded(seed: number) {
  let state = seed
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

function simulate(n: number, mode: Mode, seed: number) {
  const random = seeded(seed)
  const g = deal(n, mode, random)
  const { rounds, cash, removed } = rules(n, mode)
  const checks = [...g.checks].sort()
  const homes = [...g.homes, ...g.market].sort()

  const verify = (condition: boolean, invariant: string) => {
    if (!condition) throw new Error(invariant + ' — ' + [n, mode, seed, g.phase, g.round].join('/'))
  }
  let steps = 0
  while (g.phase !== 'finished') {
    verify(++steps <= 500, 'Game did not finish')
    if (g.between) {
      verify(advance(g), 'Could not advance')
    } else {
      const eligible = g.players.flatMap((p, i) => (p.hand.length && p.chosen === null ? [i] : []))
      const seat = g.phase === 'buy' ? g.turn : eligible[Math.floor(random() * eligible.length)]
      const action = chooseMove(viewFor(g, seat), seat, random)
      verify(!!action && play(g, seat, action), 'Illegal bot action')
      verify(
        g.players.every((p) => Number.isInteger(p.cash) && p.cash >= 0),
        'Invalid balance',
      )
    }
  }

  const buys = g.history.filter((h) => h.phase === 'buy')
  verify(buys.length === rounds, 'Wrong round count')
  // Replay the public ledger independently for each seat. Room-wide totals
  // alone would miss two players receiving each other's property or check.
  const accounts = g.players.map(() => ({ cash, homes: new Set<number>(), checks: 0 }))
  for (const round of g.history) {
    const seats = new Set(round.trades.map((t) => t.seat))
    if (round.phase === 'buy') {
      verify(seats.size === n && round.trades.length === n, 'Missing or repeated buyer')
    } else {
      verify(
        accounts.every((a, i) => seats.has(i) === a.homes.size > 0),
        'Wrong set of sellers',
      )
      verify(
        round.automatic ? seats.size === 1 : seats.size === round.trades.length,
        'Repeated seller',
      )
    }
    for (const { seat, home, amount } of round.trades) {
      const account = accounts[seat]
      if (round.phase === 'buy') {
        account.cash -= amount
        if (home) account.homes.add(home)
        else verify(mode === 'shortage' && amount === 0, 'Charged without a property')
      } else {
        verify(account.homes.delete(home), 'Sold a property the player did not hold')
        account.checks += amount
      }
    }
  }
  const spent = buys.flatMap((h) => h.trades).reduce((sum, t) => sum + t.amount, 0)
  const sold = g.history
    .filter((h) => h.phase === 'sell')
    .flatMap((h) => h.trades.map((t) => t.home))
  verify(sold.length === 30 - removed && sold.sort().join() === homes.join(), 'House conservation')
  verify(
    !g.market.length &&
      !g.homes.length &&
      !g.checks.length &&
      g.players.every((p) => !p.hand.length),
    'Leftover cards',
  )
  verify(
    checks.join() ===
      g.players
        .flatMap((p) => p.checks)
        .sort()
        .join(),
    'Check conservation',
  )
  const totals = scores(g)
  for (const { seat, cash, checks, total, rank } of totals) {
    const account = accounts[seat]
    verify(!account.homes.size, 'Unsold properties')
    verify(cash === account.cash && checks === account.checks, 'Wrong personal balance')
    verify(total === cash + checks, 'Wrong personal total')
    const ahead = totals.filter((p) => p.total > total || (p.total === total && p.cash > cash))
    verify(rank === ahead.length + 1, 'Wrong personal rank')
  }
  verify(
    totals.reduce((sum, p) => sum + p.total, 0) ===
      n * cash - spent + checks.reduce((a, b) => a + b, 0),
    'Money conservation',
  )
  verify(totals[0].rank === 1 && totals.every((p) => p.total <= totals[0].total), 'Invalid result')
}

describe('10,000 reproducible games', () => {
  for (const n of [3, 4, 5, 6])
    for (const mode of ['classic', 'shortage'] as const) {
      it(
        n + ' players · ' + mode,
        () => {
          for (let seed = 1; seed <= 1250; seed++) simulate(n, mode, seed)
        },
        30000,
      )
    }
  it('only acts when eligible', () => {
    const game = deal(3, 'classic')
    const seat = (game.turn + 1) % 3
    expect(chooseMove(viewFor(game, seat), seat)).toBeNull()
  })
})
