import { describe, it, expect } from 'vitest'
import {
  addBot,
  backToLobby,
  createTable,
  disconnect,
  expireTurn,
  GUEST_WAIT,
  HOST,
  join,
  makePlayer,
  project,
  removeOrReplace,
  start,
  submit,
  syncTurnClock,
} from '../src/game/table'
import type { Command } from '../src/game/table'
import { advance, play } from '../src/game/engine'

function setup() {
  const t = createTable('123456', 'Kuba', 3)
  join(t, makePlayer('a', 'Alena', 2))
  join(t, makePlayer('b', 'Bruno', 1))
  start(t)
  return t
}

describe('turn clock', () => {
  it('rejects late bids, passes once and starts a fresh clock for the next bidder', () => {
    const table = setup()
    const game = table.game!
    const first = game.turn
    const lowest = game.market[0]
    const deadline = table.turnEndsAt!
    const bid: Command = {
      id: 'late',
      revision: 0,
      match: 1,
      round: 1,
      move: { kind: 'bid', amount: 5 },
    }
    expect(expireTurn(table, deadline - 1)).toBe(false)
    expect(submit(table, table.players[first].id, bid, deadline)).toBe(false)
    expect(expireTurn(table, deadline)).toBe(true)
    expect(game.players[first].award).toBe(lowest)
    syncTurnClock(table, deadline)
    expect(table.turnEndsAt).toBe(deadline + 30_000)
    expect(expireTurn(table, deadline)).toBe(false)
    expect(submit(table, table.players[game.turn].id, bid, deadline + 29_999)).toBe(true)
    syncTurnClock(table, deadline + 29_999)
    expect(table.turnEndsAt).toBe(deadline + 59_999)
  })

  it('freezes the remaining time during a pause and clears it in the lobby', () => {
    const table = setup()
    const deadline = table.turnEndsAt!
    disconnect(table, 'a', deadline - 3200)
    syncTurnClock(table, deadline - 3200)
    expect(table.turnEndsAt).toBeNull()
    expect(expireTurn(table, deadline)).toBe(false)
    join(table, table.players[1])
    syncTurnClock(table, deadline + 5000)
    expect(table.turnEndsAt).toBe(deadline + 8200)
    backToLobby(table)
    expect(table.turnEndsAt).toBeNull()
  })

  it('keeps the shared sale deadline and sells only the lowest unconfirmed properties', () => {
    const table = setup()
    const game = table.game!
    game.phase = 'sell'
    game.players[0].hand = [19, 3]
    game.players[1].hand = [8, 24]
    game.players[2].hand = [12, 4]
    const deadline = table.turnEndsAt!
    expect(play(game, 1, { kind: 'sell', home: 24 })).toBe(true)
    syncTurnClock(table, deadline - 1000)
    expect(table.turnEndsAt).toBe(deadline)
    expect(expireTurn(table, deadline)).toBe(true)
    expect(game.history[0].trades.map((trade) => trade.home)).toEqual([3, 4, 24])
    expect(game.between).toBe(true)
    syncTurnClock(table, deadline)
    expect(table.turnEndsAt).toBeNull()
    expect(expireTurn(table, deadline + 1)).toBe(false)
  })
})

describe('host actions', () => {
  it('enforces seat limits and closed games', () => {
    const t = createTable('000111', 'Eva', 0)
    expect(start(t)).toBe(false)
    for (let i = 0; i < 5; i++) expect(addBot(t)).toBe(true)
    expect(addBot(t)).toBe(false)
    expect(start(t)).toBe(true)
    expect(join(t, makePlayer('x', 'Eva', 2))).toBe(false)
    expect(removeOrReplace(t, HOST)).toBe(false)
    expect(project(t, HOST).players.length).toBe(6)
    expect(() => project(t, 'x')).toThrow()
  })

  it('rejects duplicate or stale bids and commands from the previous match', () => {
    const t = setup()
    t.game!.turn = 1
    const c: Command = {
      id: 'play',
      revision: 0,
      round: 1,
      match: 1,
      move: { kind: 'bid', amount: 3 },
    }
    expect(submit(t, 'b', c)).toBe(false)
    expect(submit(t, 'a', c)).toBe(true)
    t.revision++
    expect(submit(t, 'b', { ...c, move: { kind: 'pass' } })).toBe(false)
    backToLobby(t)
    start(t)
    t.game!.turn = 1
    expect(submit(t, 'a', { ...c, revision: t.revision })).toBe(false)
  })

  it('accepts concurrent sale commands without leaking the chosen card', () => {
    const t = setup(),
      g = t.game!
    while (g.phase === 'buy') {
      if (g.between) advance(g)
      else play(g, g.turn, { kind: 'pass' })
    }
    const cmds: Command[] = g.players.map((p, i) => ({
      id: String(i),
      revision: 0,
      round: 1,
      match: 1,
      move: { kind: 'sell', home: p.hand[0] },
    }))
    expect(submit(t, 'a', cmds[1])).toBe(true)
    t.revision++
    expect(submit(t, 'a', cmds[1])).toBe(false)
    expect(project(t, 'b').game!.players[1]).not.toHaveProperty('chosen')
    expect(submit(t, 'b', cmds[2])).toBe(true)
    t.revision++
    expect(submit(t, HOST, cmds[0])).toBe(true)
    expect(g.between).toBe(true)
    advance(g)
    expect(submit(t, 'b', cmds[2])).toBe(false)
  })

  it('lets a guest return or permanently replaces that seat after a minute', () => {
    const t = setup()
    const old = t.players[1]
    t.game!.turn = 0
    disconnect(t, 'a', 1)
    expect(
      submit(t, HOST, { id: 'x', revision: 0, round: 1, match: 1, move: { kind: 'pass' } }),
    ).toBe(false)
    expect(join(t, old)).toBe(true)
    expect(old.offlineSince).toBeNull()
    disconnect(t, 'a', 50)
    expect(removeOrReplace(t, 'a', 50 + GUEST_WAIT - 1)).toBe(false)
    expect(removeOrReplace(t, 'a', 50 + GUEST_WAIT)).toBe(true)
    expect(t.players[1].bot).toBe(true)
    expect(join(t, old)).toBe(false)
    backToLobby(t)
    expect(t.players.length).toBe(2)
  })
})
