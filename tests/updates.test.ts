import { describe, expect, it } from 'vitest'
import { advance, deal, play } from '../src/game/engine'
import { addBot, createTable, project } from '../src/game/table'
import { applyTurn, turnUpdate } from '../src/net/updates'

function setup() {
  const table = createTable('001234', 'Růža', 3, 'shortage')
  for (let i = 0; i < 4; i++) addBot(table)
  table.game = deal(5, table.mode, () => 0.4)
  table.match = 1
  return table
}

describe('game updates', () => {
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
        const packet = JSON.stringify(turnUpdate(view))
        const next = applyTurn(guests[i], JSON.parse(packet))
        expect(next).toEqual(view)
        bytes += Buffer.byteLength(packet)
        fullBytes += Buffer.byteLength(JSON.stringify(view))
        return next!
      })
    }
    expect(bytes).toBeLessThan(fullBytes / 2)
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
