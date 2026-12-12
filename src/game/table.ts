import { deal, play, viewFor } from './engine'
import type { Game, Mode, Move } from './engine'

export const MAX_SEATS = 6
export const HOST = 'host'
export const GUEST_WAIT = 60_000
export const HOST_WAIT = 300_000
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

export function start(table: Table) {
  if (table.game || table.players.length < 3 || paused(table)) return false
  table.game = deal(table.players.length, table.mode)
  table.match++
  table.revealAt = null
  return true
}

export function backToLobby(table: Table) {
  table.game = null
  table.revealAt = null
  table.players = table.players.filter((p) => !p.id.startsWith('stand-in-'))
}

// Auction commands apply to a specific turn. A simultaneous sale only needs
// the same round: other players locking their cards also increase revision.
export function submit(table: Table, id: string, command: Command) {
  const game = table.game
  if (
    !game ||
    paused(table) ||
    table.match !== command.match ||
    command.round !== game.round ||
    command.revision > table.revision ||
    (game.phase === 'buy' && command.revision !== table.revision)
  )
    return false
  const seat = table.players.findIndex((p) => p.id === id)
  return play(game, seat, command.move)
}
