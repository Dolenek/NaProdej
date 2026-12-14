import { deal, play, viewFor } from './engine.ts'
import type { Game, Mode, Move } from './engine.ts'
import { HOST, MAX_SEATS, GUEST_WAIT } from '../net/constants.ts'

export { HOST, MAX_SEATS, GUEST_WAIT }
export const TURN_MS = 30_000
export const BOT_NAMES = ['Ada', 'Max', 'Emil', 'Zoe', 'Oskar', 'Luna']

export interface Player {
  id: string
  name: string
  avatar: number
  bot: boolean
  offlineSince: number | null
}

export interface Table {
  code: string
  players: Player[]
  mode: Mode
  game: Game | null
  revision: number
  match: number
  revealAt: number | null
  turnEndsAt: number | null
  pausedTurnMs: number | null
}

export interface Command {
  id: string
  match: number
  revision: number
  round: number
  move: Move
}

export function makePlayer(id: string, name: string, avatar: number): Player {
  return { id, name, avatar, bot: false, offlineSince: null }
}

export function createTable(
  code: string,
  name: string,
  avatar: number,
  mode: Mode = 'classic',
): Table {
  return {
    code,
    players: [makePlayer(HOST, name, avatar)],
    mode,
    match: 0,
    game: null,
    revision: 0,
    revealAt: null,
    turnEndsAt: null,
    pausedTurnMs: null,
  }
}

export function project(table: Table, id: string) {
  const seat = table.players.findIndex((p) => p.id === id)
  if (seat === -1) throw new RangeError('Not seated')
  const { code, players, game, mode, revision, match, revealAt } = table
  return {
    code,
    seat,
    players: players.map((p) => ({ ...p })),
    mode,
    revision,
    match,
    revealAt,
    turnEndsAt: table.turnEndsAt,
    game: game ? viewFor(game, seat) : null,
  }
}
export type TableView = ReturnType<typeof project>

export function join(table: Table, player: Player) {
  const existing = table.players.find((p) => p.id === player.id)
  if (existing) {
    existing.offlineSince = null
    return true
  }
  if (table.players.length >= MAX_SEATS || table.game !== null) return false
  table.players.push(player)
  return true
}

export function addBot(table: Table) {
  const avatar = BOT_NAMES.findIndex((_, index) => !table.players.some((p) => p.avatar === index))
  if (avatar === -1) return false
  return join(table, { ...makePlayer('bot-' + avatar, BOT_NAMES[avatar], avatar), bot: true })
}

export function disconnect(table: Table, id: string, now = Date.now()) {
  const p = table.players.find((p) => p.id === id)
  if (!p || p.bot || p.offlineSince !== null) return false
  p.offlineSince = now
  return true
}

export function removeOrReplace(table: Table, id: string, now = Date.now()) {
  const index = table.players.findIndex((p) => p.id === id)
  if (index <= 0) return false
  if (!table.game) {
    table.players.splice(index, 1)
  } else {
    const p = table.players[index]
    if (
      p.bot ||
      p.offlineSince === null ||
      now - p.offlineSince < GUEST_WAIT ||
      table.game.phase === 'finished'
    )
      return false
    table.players[index] = { ...p, id: 'stand-in-' + index, bot: true, offlineSince: null }
  }
  return true
}

export function paused(table: Pick<Table, 'players'>) {
  return table.players.some((p) => p.offlineSince !== null)
}

export function needsMove(game: Game, seat: number) {
  if (game.between || game.phase === 'finished') return false
  if (game.phase === 'buy') return game.turn === seat
  const player = game.players[seat]
  return player.hand.length > 0 && player.chosen === null
}

export function pauseTurn(table: Table, now = Date.now()) {
  if (table.turnEndsAt == null) return
  table.pausedTurnMs = Math.max(0, table.turnEndsAt - now)
  table.turnEndsAt = null
}

// Refresh before publishing. All sellers share one deadline, even as other
// players lock their choices or a guest reconnects.
export function syncTurnClock(table: Table, now = Date.now()) {
  const game = table.game
  if (!game || !table.players.some((p, seat) => !p.bot && needsMove(game, seat))) {
    table.turnEndsAt = null
    table.pausedTurnMs = null
  } else if (paused(table)) {
    pauseTurn(table, now)
  } else {
    table.turnEndsAt ??= now + (table.pausedTurnMs ?? TURN_MS)
    table.pausedTurnMs = null
  }
}

export function expireTurn(table: Table, now = Date.now()) {
  const game = table.game
  if (!game || paused(table) || table.turnEndsAt == null || now < table.turnEndsAt) return false
  table.turnEndsAt = null
  if (game.phase === 'buy') return play(game, game.turn, { kind: 'pass' })
  for (const [seat, player] of game.players.entries()) {
    if (!table.players[seat].bot && needsMove(game, seat)) {
      play(game, seat, { kind: 'sell', home: Math.min(...player.hand) })
    }
  }
  return true
}

export function start(table: Table) {
  if (table.game || table.players.length < 3 || paused(table)) return false
  table.game = deal(table.players.length, table.mode)
  table.match++
  table.revealAt = null
  syncTurnClock(table)
  return true
}

export function backToLobby(table: Table) {
  table.game = null
  table.revealAt = null
  syncTurnClock(table)
  table.players = table.players.filter((p) => !p.id.startsWith('stand-in-'))
}

// Auction commands apply to a specific turn. A simultaneous sale only needs
// the same round: other players locking their cards also increase revision.
export function submit(table: Table, id: string, command: Command, now = Date.now()) {
  const game = table.game
  if (
    !game ||
    paused(table) ||
    (table.turnEndsAt != null && now >= table.turnEndsAt) ||
    table.match !== command.match ||
    command.round !== game.round ||
    command.revision > table.revision ||
    (game.phase === 'buy' && command.revision !== table.revision)
  )
    return false
  const seat = table.players.findIndex((p) => p.id === id)
  if (!play(game, seat, command.move)) return false
  if (game.phase === 'buy') table.turnEndsAt = null
  return true
}
