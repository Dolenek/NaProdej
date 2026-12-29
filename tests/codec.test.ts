import { describe, expect, it } from 'vitest'
import { advance, deal, play, viewFor } from '../src/game/engine'
import { chooseMove } from '../src/game/bot'
import { createTable, join, makePlayer, project, syncTurnClock } from '../src/game/table'
import { decode, encode } from '../src/net/codec'
import type { GameMessage } from '../src/net/protocol'
import { applyTurn, turnUpdate } from '../src/net/updates'

const id = '4294967295'

describe('binary game protocol', () => {
  it('only accepts defined move codes and positive matches and rounds', () => {
    const play = encode({
      type: 'play',
      command: { id: '1', match: 1, revision: 0, round: 1, move: { kind: 'pass' } },
    })
    for (let n = 0; n < 256; n++) {
      play[play.length - 1] = n
      if (n <= 28 || (n >= 33 && n <= 62)) expect(encode(decode(play))).toEqual(play)
      else expect(() => decode(play)).toThrow('Invalid move')
    }
    play[play.length - 1] = 0
    for (const index of [2, 4]) {
      const bad = play.slice()
      bad[index] = 0
      expect(() => decode(bad)).toThrow('Invalid command')
    }
  })

  it('keeps player IDs, Unicode, bots and disconnect times intact in a full lobby', () => {
    const table = createTable('000007', 'Štěpán 🏡', 0, 'shortage')
    const names = ['"Jiří" \\', '庭園', 'Půl\ud83d', '🔑'.repeat(9), 'Zoe']
    const ids = ['4294967295', '255', '1', 'stand-in-4', 'bot-5']
    names.forEach((name, i) => {
      join(table, {
        ...makePlayer(ids[i], name, i + 1),
        bot: i >= 3,
        offlineSince: i === 0 ? 0 : i === 1 ? 1_800_000_000_000 : null,
      })
    })
    const snapshot = { type: 'state', view: project(table, '1'), sentAt: Date.now() } as const
    const packet = encode(snapshot)
    expect(decode(packet)).toStrictEqual(snapshot)
    for (let n = 0; n < packet.length; n++) expect(() => decode(packet.subarray(0, n))).toThrow()
    table.players[0].avatar = 8
    expect(() => encode({ ...snapshot, view: project(table, '1') })).toThrow()
  })

  it('preserves command identity, all moves and acknowledgements', () => {
    const messages: GameMessage[] = [
      { type: 'sync' },
      { type: 'ack', id, ok: true },
      { type: 'ack', id, ok: false },
    ]
    for (const move of [
      { kind: 'pass' },
      { kind: 'sell', home: 30 },
      { kind: 'bid', amount: 28 },
    ] as const)
      messages.push({
        type: 'play',
        command: { id, match: 128, revision: Number.MAX_SAFE_INTEGER, round: 10, move },
      })
    for (const message of messages) {
      const frame = encode(message)
      expect(decode(frame)).toStrictEqual(message)
      expect(() => decode(frame.slice(0, -1))).toThrow()
      expect(() => decode(Uint8Array.from([...frame, 0]))).toThrow()
    }
    expect(() => decode(Uint8Array.of(255))).toThrow()
  })

  for (const mode of ['classic', 'shortage'] as const) {
    for (const seats of [3, 4, 5, 6]) {
      it(`round-trips every private view and clock for ${seats} seats in ${mode}`, () => {
        let seed = seats
        const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32
        const table = createTable('000123', 'Jiří 🦊', 0, mode)
        for (let i = 1; i < seats; i++) join(table, makePlayer(String(i), 'Bára', i))
        let sentAt = 1_800_000_000_000
        const lobby = { type: 'state', view: project(table, 'host'), sentAt } as const
        expect(decode(encode(lobby))).toStrictEqual(lobby)
        const game = (table.game = deal(seats, mode, random))
        table.match = 129
        table.revision = 16380
        let json = 0,
          binary = 0
        let previous = table.players.map((p) => project(table, p.id))
        for (;;) {
          table.revision++
          sentAt += 500
          table.revealAt = game.between ? sentAt + 3200 : null
          syncTurnClock(table, sentAt)
          previous = table.players.map((p, i) => {
            const view = project(table, p.id)
            const turn = {
              ...turnUpdate(view, sentAt, previous[i]),
              ...(p.avatar === 1 ? { accepted: id } : {}),
            }
            const encoded = encode(turn)
            const decoded = decode(encoded)
            expect(decoded).toStrictEqual(turn)
            if (decoded.type !== 'turn') throw new Error('Expected turn')
            const next = applyTurn(previous[i], decoded, sentAt)
            expect(next).toStrictEqual(view)
            binary += encoded.byteLength
            json += Buffer.byteLength(JSON.stringify(turnUpdate(view, sentAt)))
            if (game.between || game.phase === 'finished') {
              const snapshot = { type: 'state', view, sentAt } as const
              expect(decode(encode(snapshot))).toStrictEqual(snapshot)
            }
            return next!
          })
          if (game.phase === 'finished') break
          if (game.between) advance(game)
          else {
            const seat =
              game.phase === 'buy'
                ? game.turn
                : game.players.findIndex((p) => p.hand.length && p.chosen === null)
            const move = chooseMove(viewFor(game, seat), seat, random)!
            expect(play(game, seat, move)).toBe(true)
          }
        }
        expect(binary).toBeLessThan(json / 10)
      })
    }
  }
})
