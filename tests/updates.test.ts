import { describe, expect, it } from 'vitest'
import { advance, deal, play } from '../src/game/engine'
import { addBot, createTable, project } from '../src/game/table'
import { applyTurn, turnUpdate } from '../src/net/updates'
import { decode, encode } from '../src/net/codec'

function setup() {
  const table = createTable('001234', 'Růža', 3, 'shortage')
  for (let i = 0; i < 4; i++) addBot(table)
  table.game = deal(5, table.mode, () => 0.4)
  table.match = 1
  return table
}

describe('game updates', () => {
  it('makes two different sealed choices indistinguishable to every other seat', () => {
    const table = setup()
    const game = table.game!
    while (game.phase === 'buy') {
      if (game.between) expect(advance(game)).toBe(true)
      else expect(play(game, game.turn, { kind: 'pass' })).toBe(true)
    }

    // Both branches start from the same real auction history. Compare the
    // actual serialized payloads, including nested fields and partial updates.
    const seller = game.players.findIndex((p, i) => i > 0 && p.hand.length >= 2)
    expect(seller).toBeGreaterThan(0)
    const [first, second] = game.players[seller].hand
    const after = (home: number) => {
      const copy = structuredClone(table)
      expect(play(copy.game!, seller, { kind: 'sell', home })).toBe(true)
      copy.revision++
      return copy.players.map((p) => project(copy, p.id))
    }
    const a = after(first)
    const b = after(second)
    for (const [seat, view] of a.entries()) {
      expect(view.game!.players[seller].ready).toBe(true)
      if (seat === seller) {
        expect(view.game!.self.chosen).toBe(first)
        expect(b[seat].game!.self.chosen).toBe(second)
      } else {
        expect(JSON.stringify(view)).toBe(JSON.stringify(b[seat]))
        const wire = (v: typeof view) => encode({ ...turnUpdate(v), sentAt: 12345 })
        expect(wire(view)).toEqual(wire(b[seat]))
      }
    }
  })

  it('rebuilds the same private view for every seat across auctions, secret choices and reveals', () => {
    const table = setup()
    const privateViews = () => table.players.map((p) => project(table, p.id))
    const game = table.game!
    let guests = privateViews()
    let bytes = 0
    let fullBytes = 0
    while (game.phase !== 'finished') {
      if (game.between) expect(advance(game)).toBe(true)
      else if (game.phase === 'buy') expect(play(game, game.turn, { kind: 'pass' })).toBe(true)
      else {
        const seat = game.players.findIndex((p) => p.hand.length && p.chosen === null)
        expect(play(game, seat, { kind: 'sell', home: game.players[seat].hand[0] })).toBe(true)
      }
      table.revision++
      const views = privateViews()
      guests = views.map((view, i) => {
        const packet = encode({ ...turnUpdate(view), sentAt: Date.now() })
        const message = decode(packet)
        if (message.type !== 'turn') throw new Error('Expected turn')
        const next = applyTurn(guests[i], message)
        expect(next).toEqual(view)
        bytes += packet.length
        fullBytes += Buffer.byteLength(JSON.stringify(view))
        return next!
      })
    }
    expect(bytes).toBeLessThan(fullBytes / 10)
  })
  it('requires a new snapshot when a revision, match or history is missing', () => {
    const t = setup()
    const a = project(t, 'host')
    t.revision++
    const update = turnUpdate(project(t, 'host'))
    expect(applyTurn(null, update)).toBeNull()
    expect(applyTurn(a, { ...update, match: 0 })).toBeNull()
    expect(applyTurn(a, { ...update, revision: 2 })).toBeNull()
    expect(applyTurn(a, { ...update, completed: 1 })).toBeNull()
  })
})
