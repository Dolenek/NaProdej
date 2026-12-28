import type { GameView, Round } from '../game/engine.ts'
import type { TableView } from '../game/table.ts'

// Only compare projected views for the same recipient. A null section
// reuses that recipient's preceding value, including any private cards.
type Player = GameView['players'][number]
export interface GameChanges extends Omit<GameView, 'history' | 'market' | 'self' | 'players'> {
  market: number[] | null
  self: GameView['self'] | null
  players: (Player | null)[]
}

export interface TurnUpdate {
  type: 'turn'
  match: number
  revision: number
  revealAt: number | null
  remainingMs: number | null
  game: GameChanges
  completed: number
  result?: Round
}

function sameNumbers(a: number[], b: number[]) {
  return a.length === b.length && a.every((n, i) => n === b[i])
}

function samePlayer(a: Player, b: Player) {
  return a.bid === b.bid && a.award === b.award && a.count === b.count && a.ready === b.ready
}

function sameSelf(a: GameView['self'], b: GameView['self']) {
  return (
    a.cash === b.cash &&
    a.chosen === b.chosen &&
    sameNumbers(a.hand, b.hand) &&
    sameNumbers(a.checks, b.checks)
  )
}

export function turnUpdate(view: TableView, sentAt: number, previous?: TableView): TurnUpdate {
  if (!view.game) throw new Error('No game in progress')
  const { match, revision, revealAt, turnEndsAt } = view
  const { history, market, self, players, ...game } = view.game
  const base =
    previous?.game &&
    previous.code === view.code &&
    previous.match === match &&
    previous.revision + 1 === revision &&
    previous.seat === view.seat &&
    previous.players[view.seat]?.id === view.players[view.seat].id &&
    previous.game.players.length === players.length
      ? previous.game
      : null
  return {
    type: 'turn',
    match,
    revision,
    revealAt,
    remainingMs: turnEndsAt === null ? null : turnEndsAt - sentAt,
    game: {
      ...game,
      market: base && sameNumbers(market, base.market) ? null : market,
      self: base && sameSelf(self, base.self) ? null : self,
      players: players.map((p, i) => (base && samePlayer(p, base.players[i]) ? null : p)),
    },
    completed: history.length,
    result: game.between ? history.at(-1) : undefined,
  }
}

/** A missing predecessor must trigger a full sync. Never guess a skipped result. */
export function applyTurn(
  view: TableView | null,
  update: TurnUpdate,
  now: number,
): TableView | null {
  if (!view?.game || view.match !== update.match || view.revision + 1 !== update.revision)
    return null
  const { revision, revealAt, remainingMs, result, game } = update
  const previous = view.game
  const history = result ? [...previous.history, result] : previous.history
  if (
    history.length !== update.completed ||
    game.players.length !== previous.players.length ||
    game.mode !== previous.mode
  )
    return null
  return {
    ...view,
    revision,
    revealAt,
    turnEndsAt: remainingMs === null ? null : now + remainingMs,
    game: {
      ...game,
      history,
      self: game.self ?? previous.self,
      market: game.market ?? previous.market,
      players: game.players.map((p, i) => p ?? previous.players[i]),
    },
  }
}
