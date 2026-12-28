import type { Round } from '../game/engine'
import type { Player, TableView } from '../game/table'
import type { GameMessage } from './protocol'
import type { TurnUpdate } from './updates'

// Ordered, reliable frames on both routes. A turn is self-contained except
// for the roster and history already checked by applyTurn.
const SYNC = 0,
  PLAY = 1,
  ACK = 2,
  STATE = 3,
  TURN = 4,
  TURN_ACK = 5
const phases = ['buy', 'sell', 'finished'] as const
const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true })

type Roster = [string, string, number, boolean, number | null][]

function writeTable(out: number[], table: TableView) {
  const roster: Roster = table.players.map((p) => [p.id, p.name, p.avatar, p.bot, p.offlineSince])
  const data = encoder.encode(JSON.stringify(roster))
  integer(out, Number(table.code))
  out.push(table.seat, Number(table.mode === 'shortage'))
  integer(out, table.match)
  integer(out, table.revision)
  integer(out, table.revealAt ?? 0)
  integer(out, table.turnEndsAt ?? 0)
  integer(out, data.length)
  out.push(...data)
}

// Most values (ranks, seats, bills, counts) fit in one byte. Use unsigned
// base-128 for unbounded counters, timestamps and length prefixes.
function integer(out: number[], value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('Invalid integer')
  while (value >= 128) {
    out.push(128 + (value % 128))
    value = Math.floor(value / 128)
  }
  out.push(value)
}

function writeRound(out: number[], r: Round) {
  out.push(Number(r.phase === 'sell'), r.round, Number(r.automatic ?? false), r.trades.length)
  for (const t of r.trades) out.push(t.seat, t.home, t.amount)
}

// Keep the exact millisecond deadline, including an already elapsed one.
// Zero means absent, odd values are nonnegative offsets, even ones negative.
function deadline(out: number[], at: number | null, sentAt: number) {
  if (at === null) {
    out.push(0)
    return
  }
  const delta = at - sentAt
  integer(out, delta >= 0 ? delta * 2 + 1 : -delta * 2)
}

// Each field before standings fits in five bits. Restart on a byte
// boundary for each game. Scores use whole bytes.
function writeGame(out: number[], g: TurnUpdate['game']) {
  const fields = [
    Number(g.mode === 'shortage'),
    phases.indexOf(g.phase),
    g.round,
    g.turn + 1,
    Number(g.between),
    g.checksRemaining,
    g.market.length,
    ...g.market,
    g.players.length,
  ]
  for (const p of g.players) {
    // Zero is a valid award in shortage mode. Reserve zero on the wire for null.
    fields.push(p.bid, p.award === null ? 0 : p.award + 1, p.count * 2 + Number(p.ready))
  }
  const { cash, chosen, hand, checks } = g.self
  fields.push(cash, chosen ?? 0, hand.length, ...hand, checks.length, ...checks)
  let bits = 0,
    pending = 0
  for (const n of fields) {
    if (!Number.isInteger(n) || n < 0 || n > 31) throw new RangeError('Invalid game field')
    pending |= n << bits
    bits += 5
    if (bits >= 8) {
      out.push(pending & 255)
      pending >>= 8
      bits -= 8
    }
  }
  if (bits) out.push(pending)
  if (g.standings) {
    for (const s of g.standings) out.push(s.seat, s.cash, s.checks, s.total, s.rank)
  }
}

// The table API uses strings, the transport uses a per-session counter.
function writeId(out: number[], id: string) {
  const n = Number(id)
  if (String(n) !== id) throw new RangeError('Invalid command id')
  integer(out, n)
}

export function encode(message: GameMessage) {
  const out: number[] = []
  if (message.type === 'sync') out.push(SYNC)
  else if (message.type === 'ack') {
    out.push(ACK, Number(message.ok))
    writeId(out, message.id)
  } else if (message.type === 'play') {
    const { id, match, revision, round, move } = message.command
    out.push(PLAY)
    writeId(out, id)
    integer(out, match)
    integer(out, revision)
    out.push(round, move.kind === 'pass' ? 0 : move.kind === 'bid' ? move.amount : 32 + move.home)
  } else if (message.type === 'state') {
    // Infrequent snapshots keep names and roster metadata in JSON.
    const { game } = message.view
    out.push(STATE)
    integer(out, message.sentAt)
    writeTable(out, message.view)
    out.push(Number(!!game))
    if (game) {
      writeGame(out, game)
      out.push(game.history.length)
      for (const r of game.history) writeRound(out, r)
    }
  } else {
    if (message.accepted === undefined) out.push(TURN)
    else {
      out.push(TURN_ACK)
      writeId(out, message.accepted)
    }
    integer(out, message.match)
    integer(out, message.revision)
    integer(out, message.sentAt)
    deadline(out, message.revealAt, message.sentAt)
    deadline(out, message.turnEndsAt, message.sentAt)
    writeGame(out, message.game)
    out.push(message.completed)
    if (message.result) writeRound(out, message.result)
  }
  return Uint8Array.from(out)
}

export function decode(data: Uint8Array): GameMessage {
  let pos = 0
  function byte() {
    if (pos >= data.length) throw new RangeError('Truncated message')
    return data[pos++]
  }
  function uint() {
    let value = 0
    for (let scale = 1; scale <= Number.MAX_SAFE_INTEGER; scale *= 128) {
      const n = byte()
      value += (n & 127) * scale
      if (n < 128 && Number.isSafeInteger(value)) return value
    }
    throw new RangeError('Invalid integer')
  }
  function list<T>(read: () => T, length = byte()) {
    return Array.from({ length }, read)
  }
  function readDeadline(sentAt: number) {
    const n = uint()
    return n === 0 ? null : sentAt + (n % 2 ? (n - 1) / 2 : -n / 2)
  }
  function readRound(): Round {
    const phase = byte() ? 'sell' : 'buy'
    const round = byte()
    const automatic = !!byte()
    const trades = list(() => ({ seat: byte(), home: byte(), amount: byte() }))
    return automatic ? { phase, round, trades, automatic } : { phase, round, trades }
  }
  function readGame(): TurnUpdate['game'] {
    let bits = 0,
      pending = 0
    function field() {
      if (bits < 5) {
        pending |= byte() << bits
        bits += 8
      }
      const n = pending & 31
      pending >>= 5
      bits -= 5
      return n
    }
    const mode = field() ? 'shortage' : 'classic'
    const phase = phases[field()]
    if (!phase) throw new RangeError('Invalid phase')
    const round = field(),
      turn = field() - 1,
      between = !!field(),
      checksRemaining = field()
    const market = list(field, field())
    const players = list(() => {
      const bid = field(),
        award = field(),
        flags = field()
      return { bid, award: award ? award - 1 : null, count: flags >> 1, ready: !!(flags & 1) }
    }, field())
    const self = {
      cash: field(),
      chosen: field() || null,
      hand: list(field, field()),
      checks: list(field, field()),
    }
    const standings =
      phase === 'finished'
        ? list(
            () => ({ seat: byte(), cash: byte(), checks: byte(), total: byte(), rank: byte() }),
            players.length,
          )
        : null
    return { mode, phase, round, turn, between, checksRemaining, market, players, self, standings }
  }
  function read(): GameMessage {
    const tag = byte()
    switch (tag) {
      case SYNC:
        return { type: 'sync' }
      case ACK:
        return { type: 'ack', ok: !!byte(), id: String(uint()) }
      case PLAY: {
        const key = String(uint()),
          match = uint(),
          revision = uint(),
          round = byte(),
          n = byte()
        return {
          type: 'play',
          command: {
            id: key,
            match,
            revision,
            round,
            move:
              n === 0
                ? { kind: 'pass' }
                : n < 32
                  ? { kind: 'bid', amount: n }
                  : { kind: 'sell', home: n - 32 },
          },
        }
      }
      case STATE: {
        const sentAt = uint()
        const code = String(uint()).padStart(6, '0')
        const seat = byte(),
          mode = byte() ? 'shortage' : 'classic'
        const match = uint(),
          revision = uint(),
          revealAt = uint() || null,
          turnEndsAt = uint() || null
        const size = uint()
        const roster: Roster = JSON.parse(decoder.decode(data.subarray(pos, pos + size)))
        const players: Player[] = roster.map(([id, name, avatar, bot, offlineSince]) => ({
          id,
          name,
          avatar,
          bot,
          offlineSince,
        }))
        pos += size
        const game = byte() ? { ...readGame(), history: list(readRound) } : null
        return {
          type: 'state',
          sentAt,
          view: { code, seat, mode, match, revision, revealAt, turnEndsAt, players, game },
        }
      }
      case TURN_ACK:
      case TURN: {
        const receipt = tag === TURN_ACK ? { accepted: String(uint()) } : {}
        const match = uint(),
          revision = uint(),
          sentAt = uint()
        const revealAt = readDeadline(sentAt),
          turnEndsAt = readDeadline(sentAt)
        const game = readGame()
        const completed = byte()
        const result = game.between ? readRound() : undefined
        return {
          type: 'turn',
          ...receipt,
          match,
          revision,
          sentAt,
          revealAt,
          turnEndsAt,
          game,
          completed,
          result,
        }
      }
      default:
        throw new RangeError('Unknown message')
    }
  }
  const message = read()
  if (pos !== data.length) throw new RangeError('Trailing bytes')
  return message
}
