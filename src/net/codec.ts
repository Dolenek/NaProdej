import type { Move, Round } from '../game/engine'
import { TURN_MS } from '../game/table.ts'
import type { Player, TableView } from '../game/table'
import type { GameMessage } from './protocol'
import type { GameChanges } from './updates'
import { MAX_SEATS } from './constants.ts'

// Both routes use ordered, reliable frames. applyTurn checks the exact
// predecessor before reusing sections absent from a turn.
const SYNC = 0,
  PLAY = 1,
  ACK = 2,
  STATE = 3
// A turn's low nibble names optional fields. The first match is by far
// the most common, and a reveal normally has no active turn clock.
const TURN = 0x10,
  RECEIPT = 1,
  MATCH = 2,
  REVEAL = 4,
  CLOCK = 8
const phases = ['buy', 'sell', 'finished'] as const
const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

// IDs and names are short. Preserve JSON's escaping of lone UTF-16 surrogates
// (e.g. an emoji split by a nickname length limit) instead of replacing them.
function writeText(out: number[], value: string) {
  const data = encoder.encode(JSON.stringify(value).slice(1, -1))
  if (data.length > 255) throw new RangeError('Roster field too long')
  out.push(data.length, ...data)
}

function writeTable(out: number[], table: TableView) {
  const { players, seat } = table
  if (players.length > MAX_SEATS || seat < 0 || seat >= players.length)
    throw new RangeError('Invalid seat')
  integer(out, Number(table.code))
  out.push((players.length << 4) | (seat << 1) | Number(table.mode === 'shortage'))
  integer(out, table.match)
  integer(out, table.revision)
  integer(out, table.revealAt ?? 0)
  integer(out, table.turnEndsAt ?? 0)
  for (const p of players) {
    if (!Number.isInteger(p.avatar) || p.avatar < 0 || p.avatar > 5)
      throw new RangeError('Invalid avatar')
    out.push(p.avatar | (p.bot ? 8 : 0) | (p.offlineSince === null ? 0 : 16))
    if (p.offlineSince !== null) integer(out, p.offlineSince)
    writeText(out, p.id)
    writeText(out, p.name)
  }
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
  if (r.round < 1 || r.round > 15) throw new RangeError('Invalid round')
  out.push(r.round | (r.phase === 'sell' ? 16 : 0) | (r.automatic ? 32 : 0), r.trades.length)
  for (const t of r.trades) out.push((t.seat << 5) | t.home, t.amount)
}

// Section mask: six seats, market, private hand. An empty array must
// clear the old cards, whereas an absent section retains them.
const MARKET = 64
const SELF = 128

function writeGame(out: number[], g: GameChanges, completed: number) {
  if (
    g.round < 1 ||
    g.round > 15 ||
    g.turn < -1 ||
    g.turn >= g.players.length ||
    g.checksRemaining < 0 ||
    g.checksRemaining > 31 ||
    g.players.length < 3 ||
    g.players.length > 6 ||
    completed < 0 ||
    completed > 31
  )
    throw new RangeError('Invalid game header')
  let mask = (g.market ? MARKET : 0) | (g.self ? SELF : 0)
  for (const [seat, p] of g.players.entries()) if (p) mask |= 1 << seat
  out.push(
    mask,
    g.round |
      (phases.indexOf(g.phase) << 4) |
      (g.between ? 64 : 0) |
      (g.mode === 'shortage' ? 128 : 0),
    ((g.turn + 1) << 5) | g.checksRemaining,
    (g.players.length << 5) | completed,
  )
  // Market, players and hands fit in five-bit fields. Scores use whole bytes.
  const fields = g.market ? [g.market.length, ...g.market] : []
  for (const p of g.players) {
    if (!p) continue
    // Zero is a valid award in shortage mode. Reserve zero on the wire for null.
    fields.push(p.bid, p.award === null ? 0 : p.award + 1, p.count * 2 + Number(p.ready))
  }
  if (g.self) {
    const { cash, chosen, hand, checks } = g.self
    fields.push(cash, chosen ?? 0, hand.length, ...hand, checks.length, ...checks)
  }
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
    const { game } = message.view
    out.push(STATE)
    integer(out, message.sentAt)
    writeTable(out, message.view)
    out.push(Number(!!game))
    if (game) {
      writeGame(out, game, game.history.length)
      for (const r of game.history) writeRound(out, r)
    }
  } else {
    const { accepted, match, revision, revealAt, remainingMs } = message
    out.push(
      TURN |
        (accepted === undefined ? 0 : RECEIPT) |
        (match === 1 ? 0 : MATCH) |
        (revealAt === null ? 0 : REVEAL) |
        (remainingMs === null ? 0 : CLOCK),
    )
    if (accepted !== undefined) writeId(out, accepted)
    if (match !== 1) integer(out, match)
    integer(out, revision)
    if (revealAt !== null) integer(out, revealAt)
    if (remainingMs !== null) {
      // Fresh deadlines need one byte. Keep exact milliseconds even if the
      // deadline elapsed or the host's wall clock moved backwards.
      const elapsed = TURN_MS - remainingMs
      integer(out, elapsed >= 0 ? elapsed * 2 : -elapsed * 2 - 1)
    }
    writeGame(out, message.game, message.completed)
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
  function readText(): string {
    const length = byte()
    if (pos + length > data.length) throw new RangeError('Truncated roster')
    const value = decoder.decode(data.subarray(pos, pos + length))
    pos += length
    return JSON.parse('"' + value + '"')
  }
  function readPlayer(): Player {
    const flags = byte()
    const avatar = flags & 7
    if (flags > 31 || avatar > 5) throw new RangeError('Invalid player')
    const offlineSince = flags & 16 ? uint() : null
    return { id: readText(), name: readText(), avatar, bot: !!(flags & 8), offlineSince }
  }
  function readRemaining() {
    const n = uint()
    return TURN_MS - (n % 2 ? -(n + 1) / 2 : n / 2)
  }
  function readMove(): Move {
    const n = byte()
    if (n === 0) return { kind: 'pass' }
    if (n <= 28) return { kind: 'bid', amount: n }
    if (n >= 33 && n <= 62) return { kind: 'sell', home: n - 32 }
    throw new RangeError('Invalid move')
  }
  function readRound(): Round {
    const header = byte()
    const phase = header & 16 ? 'sell' : 'buy'
    const round = header & 15
    const automatic = !!(header & 32)
    const trades = list(() => {
      const property = byte()
      return { seat: property >> 5, home: property & 31, amount: byte() }
    })
    return automatic ? { phase, round, trades, automatic } : { phase, round, trades }
  }
  function readGame(): { game: GameChanges; completed: number } {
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
    const mask = byte(),
      status = byte(),
      auction = byte(),
      counts = byte()
    const mode = status & 128 ? 'shortage' : 'classic'
    const phase = phases[(status >> 4) & 3]
    const round = status & 15,
      between = !!(status & 64)
    const turn = (auction >> 5) - 1,
      checksRemaining = auction & 31
    const seats = counts >> 5,
      completed = counts & 31
    if (!phase || !round || seats < 3 || seats > 6 || turn >= seats)
      throw new RangeError('Invalid game header')
    const market = mask & MARKET ? list(field, field()) : null
    const players = Array.from({ length: seats }, (_, seat) => {
      if (!(mask & (1 << seat))) return null
      const bid = field(),
        award = field(),
        flags = field()
      return { bid, award: award ? award - 1 : null, count: flags >> 1, ready: !!(flags & 1) }
    })
    const self =
      mask & SELF
        ? {
            cash: field(),
            chosen: field() || null,
            hand: list(field, field()),
            checks: list(field, field()),
          }
        : null
    const standings =
      phase === 'finished'
        ? list(
            () => ({ seat: byte(), cash: byte(), checks: byte(), total: byte(), rank: byte() }),
            players.length,
          )
        : null
    return {
      completed,
      game: {
        mode,
        phase,
        round,
        turn,
        between,
        checksRemaining,
        market,
        players,
        self,
        standings,
      },
    }
  }
  function readSnapshot() {
    const { game, completed } = readGame()
    const { market, players, self } = game
    if (!market || !self || !players.every((p) => p !== null))
      throw new RangeError('Incomplete snapshot')
    return { ...game, market, players, self, history: list(readRound, completed) }
  }
  function read(): GameMessage {
    const tag = byte()
    if ((tag & 0xf0) === TURN) {
      const receipt = tag & RECEIPT ? { accepted: String(uint()) } : {}
      const match = tag & MATCH ? uint() : 1
      const revision = uint()
      const revealAt = tag & REVEAL ? uint() : null
      const remainingMs = tag & CLOCK ? readRemaining() : null
      const { game, completed } = readGame()
      const result = game.between ? readRound() : undefined
      return {
        type: 'turn',
        ...receipt,
        match,
        revision,
        revealAt,
        remainingMs,
        game,
        completed,
        result,
      }
    }
    switch (tag) {
      case SYNC:
        return { type: 'sync' }
      case ACK:
        return { type: 'ack', ok: !!byte(), id: String(uint()) }
      case PLAY: {
        // uint() bounds the ID and revision to nonnegative safe integers.
        const id = String(uint()),
          match = uint(),
          revision = uint(),
          round = byte()
        if (!match || !round) throw new RangeError('Invalid command')
        return {
          type: 'play',
          command: { id, match, revision, round, move: readMove() },
        }
      }
      case STATE: {
        const sentAt = uint()
        const code = String(uint()).padStart(6, '0')
        const header = byte(),
          count = header >> 4,
          seat = (header >> 1) & 7,
          mode = header & 1 ? 'shortage' : 'classic'
        if (count > MAX_SEATS || seat >= count) throw new RangeError('Invalid seat')
        const match = uint(),
          revision = uint(),
          revealAt = uint() || null,
          turnEndsAt = uint() || null
        const players = list(readPlayer, count)
        const game = byte() ? readSnapshot() : null
        if (game && (game.players.length !== count || game.mode !== mode))
          throw new RangeError('Inconsistent snapshot')
        return {
          type: 'state',
          sentAt,
          view: { code, seat, mode, match, revision, revealAt, turnEndsAt, players, game },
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
