import type { GameView, Round } from '../game/engine.ts'
import type { TableView } from '../game/table.ts'

// Roster changes, starts and reconnects use a full private snapshot. During a
// turn only the current game and (on a reveal) one public round can change.
export interface TurnUpdate {
  type: 'turn'
  match: number
  revision: number
  revealAt: number | null
  game: Omit<GameView, 'history'>
  completed: number
  result?: Round
}

export function turnUpdate(view: TableView): TurnUpdate {
  if (!view.game) throw new Error('No game in progress')
  const { match, revision, revealAt } = view
  const { history, ...game } = view.game
  return {
    type: 'turn',
    match,
    revision,
    revealAt,
    game,
    completed: history.length,
    result: game.between ? history.at(-1) : undefined,
  }
}

/** A missing predecessor must trigger a full sync. Never guess a skipped result. */
export function applyTurn(view: TableView | null, update: TurnUpdate): TableView | null {
  if (!view?.game || view.match !== update.match || view.revision + 1 !== update.revision)
    return null
  const { revision, revealAt, result } = update
  const previous = view.game.history
  const history = result ? [...previous, result] : previous
  if (history.length !== update.completed) return null
  return { ...view, revision, revealAt, game: { ...update.game, history } }
}
