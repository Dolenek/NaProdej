export type Mode = 'classic' | 'shortage'
export type Phase = 'buy' | 'sell' | 'finished'
export type Move =
  { kind: 'bid'; amount: number } | { kind: 'pass' } | { kind: 'sell'; home: number }

// Money is always expressed in whole $1,000 bills. Cash includes the bid
// until the player leaves the auction or wins it.
interface Account {
  cash: number
  hand: number[]
  checks: number[]
  bid: number
  award: number | null // null = active; 0 = first withdrawal in shortage mode
  chosen: number | null
}

export interface Trade {
  seat: number
  home: number
  amount: number
}

export interface Round {
  phase: 'buy' | 'sell'
  round: number
  trades: Trade[]
  automatic?: boolean
}

export interface Game {
  mode: Mode
  phase: Phase
  round: number
  turn: number
  between: boolean
  players: Account[]
  homes: number[]
  checks: number[]
  market: number[]
  history: Round[]
}

export function rules(count: number, mode: Mode) {
  if (!Number.isInteger(count) || count < 3 || count > 6) throw new RangeError('3–6 players')
  const cash = [28, 21, 16, 14][count - 3]
  const removed = (mode === 'shortage' ? [10, 0, 2, 0] : [0, 2, 0, 0])[count - 3]
  const perRound = mode === 'shortage' ? count - 1 : count
  return { cash, removed, perRound, rounds: (30 - removed) / perRound }
}

export const homeDeck = Array.from({ length: 30 }, (_, i) => i + 1)
export const checkDeck = Array.from({ length: 30 }, (_, i) => (i < 2 ? 0 : Math.floor(i / 2) + 1))
const ascending = (a: number, b: number) => a - b

function shuffle(deck: number[], skip: number, random: () => number) {
  const values = [...deck]
  for (let i = values.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[values[i], values[j]] = [values[j], values[i]]
  }
  return values.slice(skip)
}

function drawRandom() {
  return crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32
}

export function deal(count: number, mode: Mode, random = drawRandom): Game {
  const { cash, removed, perRound } = rules(count, mode)
  const homes = shuffle(homeDeck, removed, random)
  return {
    mode,
    phase: 'buy',
    round: 1,
    turn: Math.floor(random() * count),
    between: false,
    players: Array.from({ length: count }, () => ({
      cash,
      hand: [],
      checks: [],
      bid: 0,
      award: null,
      chosen: null,
    })),
    market: homes.splice(0, perRound).sort(ascending),
    homes,
    checks: shuffle(checkDeck, removed, random),
    history: [],
  }
}

export function minimumBid(players: { bid: number }[]) {
  return Math.max(...players.map((p) => p.bid)) + 1
}

function price(bid: number, home: number, winner: boolean) {
  if (home === 0) return 0
  return winner ? bid : Math.ceil(bid / 2)
}

// The first shortage withdrawal leaves the market unchanged. Count active
// bidders to distinguish it from the next withdrawal in both UI and play.
export function auctionExit(
  game: { market: number[]; players: Pick<Account, 'bid' | 'award'>[] },
  seat: number,
) {
  const active = game.players.filter((p) => p.award === null).length
  const home = game.market.length < active ? 0 : game.market[0]
  const bid = game.players[seat].bid
  const cost = price(bid, home, active === 1)
  return { home, cost, refund: bid - cost }
}

function takeHome(game: Game, seat: number) {
  const p = game.players[seat]
  const { home, cost } = auctionExit(game, seat)
  p.award = home
  p.cash -= cost
  if (home) {
    game.market.shift()
    p.hand.push(home)
  }
}

function auction(game: Game, seat: number, move: Move): boolean {
  const p = game.players[seat]
  if (game.turn !== seat || p.award !== null || move.kind === 'sell') return false
  if (move.kind === 'bid') {
    const { amount } = move
    if (!Number.isInteger(amount) || amount < minimumBid(game.players) || amount > p.cash)
      return false
    p.bid = amount
  } else {
    takeHome(game, seat)
  }

  do {
    game.turn = (game.turn + 1) % game.players.length
  } while (game.players[game.turn].award !== null)

  if (game.market.length === 1) {
    takeHome(game, game.turn)
    const trades = game.players.map((player, index) => ({
      seat: index,
      home: player.award!,
      amount: price(player.bid, player.award!, index === game.turn),
    }))
    game.history.push({
      phase: 'buy',
      round: game.round,
      trades: trades.sort((a, b) => a.home - b.home),
    })
    game.between = true
  }
  return true
}

function pay(game: Game, seat: number, home: number): Trade {
  const p = game.players[seat]
  const amount = game.market.shift()!
  p.hand.splice(p.hand.indexOf(home), 1)
  p.chosen = null
  p.checks.push(amount)
  return { seat, home, amount }
}

function sell(game: Game, seat: number, home: number) {
  const p = game.players[seat]
  if (p.chosen !== null || !p.hand.includes(home)) return false
  p.chosen = home
  if (game.players.some((player) => player.hand.length && player.chosen === null)) return true
  const trades = game.players
    .flatMap((player, index) =>
      player.chosen === null ? [] : [{ seat: index, home: player.chosen }],
    )
    .sort((a, b) => a.home - b.home)
    .map((item) => pay(game, item.seat, item.home))
  game.history.push({ phase: 'sell', round: game.round, trades })
  game.between = true
  return true
}

/** Apply one legal action to the host's game. Rejections never mutate it. */
export function play(game: Game, seat: number, move: Move): boolean {
  if (game.between || game.phase === 'finished' || !Number.isInteger(seat) || !game.players[seat])
    return false
  if (game.phase === 'buy') return auction(game, seat, move)
  return move.kind === 'sell' && sell(game, seat, move.home)
}

/** The host advances only after the table has seen the result. */
export function advance(game: Game) {
  if (!game.between) return false
  game.between = false
  game.round++
  if (game.phase === 'buy') {
    for (const p of game.players) {
      p.bid = 0
      p.award = null
    }
    if (game.homes.length) {
      const { perRound } = rules(game.players.length, game.mode)
      game.market = game.homes.splice(0, perRound).sort(ascending)
      return true
    }
    game.phase = 'sell'
    game.round = 1
    game.turn = -1
  }
  const sellers = game.players.filter((p) => p.hand.length)
  if (sellers.length === 0) {
    game.phase = 'finished'
    game.round--
  } else if (sellers.length === 1) {
    const last = game.players.indexOf(sellers[0])
    game.market = game.checks.splice(0).sort(ascending)
    const trades = [...sellers[0].hand].sort(ascending).map((home) => pay(game, last, home))
    game.history.push({ phase: 'sell', round: game.round, trades, automatic: true })
    game.between = true
  } else {
    game.market = game.checks.splice(0, sellers.length).sort(ascending)
  }
  return true
}

export function scores(game: Game) {
  return game.players
    .map((p, seat) => {
      const checks = p.checks.reduce((sum, c) => sum + c, 0)
      return { seat, cash: p.cash, checks, total: p.cash + checks }
    })
    .sort((a, b) => b.total - a.total || b.cash - a.cash)
    .map((item, _, all) => ({
      ...item,
      rank: 1 + all.findIndex((x) => x.total === item.total && x.cash === item.cash),
    }))
}

// Build every outbound view from an allow-list. Unseen cards and other
// people's selections cannot slip into a message when Game grows new fields.
export function viewFor(game: Game, seat: number) {
  const { mode, phase, turn, round, between, market, history, players } = game
  const { cash, hand, checks, chosen } = players[seat]
  return {
    mode,
    phase,
    turn,
    round,
    between,
    market: [...market],
    history: [...history],
    players: players.map((p) => ({
      bid: p.bid,
      award: p.award,
      count: p.hand.length,
      ready: p.chosen !== null,
    })),
    self: { cash, hand: [...hand].sort(ascending), checks: [...checks], chosen },
    standings: phase === 'finished' ? scores(game) : null,
    checksRemaining: game.checks.length,
  }
}
export type GameView = ReturnType<typeof viewFor>
