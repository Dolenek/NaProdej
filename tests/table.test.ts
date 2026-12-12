import { describe, it, expect } from 'vitest'
import {
  addBot,
  backToLobby,
  createTable,
  disconnect,
  GUEST_WAIT,
  HOST,
  join,
  makePlayer,
  project,
  removeOrReplace,
  start,
  submit,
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
