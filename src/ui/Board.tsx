import { useEffect, useState } from 'react'
import {
  ArrowRight,
  Banknote,
  Bot,
  Check,
  ChevronRight,
  CircleCheck,
  History,
  House,
  LockKeyhole,
  Minus,
  Plus,
  RotateCcw,
  Timer,
  Trophy,
  Wallet,
  WifiOff,
} from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { auctionExit, minimumBid, rules } from '../game/engine'
import type { GameView, Round } from '../game/engine'
import { GUEST_WAIT, paused } from '../game/table'
import type { Player, TableView } from '../game/table'
import { session } from '../net/session'
import { Dialog } from './Common'
import { Avatar, Bills, Cheque, PropertyCard } from './Illustrations'
import { useText } from './language'
import { AuctionGavel } from './AuctionGavel'
import { TableEffects } from './TableEffects'
import { playSound } from './sound'
import './board.css'

interface BoardProps {
  view: TableView
  game: GameView
  pending: boolean
}

// Stagger the initial deal only. The caption and the rows must move together
// when a tall phone bid panel gives way to the shorter waiting panel.
const tableLayout = { duration: 0.22, delay: 0, ease: 'easeOut' } as const

export function PhaseTitle({ game, count }: { game: GameView; count: number }) {
  const { t } = useText()
  const buying = game.phase === 'buy'
  const total = rules(count, game.mode).rounds
  if (game.phase === 'finished') return <h2 className="phase-title">{t('Výsledky', 'Results')}</h2>
  return (
    <div className="phase-title">
      {buying ? <AuctionGavel /> : <Banknote />}
      <strong>{buying ? t('Dražba', 'Auction') : t('Prodej', 'Sale')}</strong>
      <span>
        {t('Kolo', 'Round')} {game.round}
        {buying || game.mode === 'classic' ? ' / ' + total : ''}
      </span>
    </div>
  )
}

function YourTurn() {
  const { t } = useText()
  return (
    <span className="your-turn">
      {t('Jsi na ', 'Your ')}
      <em>{t('tahu', 'turn')}</em>
      <svg viewBox="0 0 30 32" aria-hidden="true">
        <path d="M3 9 15 0l3 5L4 12ZM6 15l21-2 1 6-22-1ZM4 21l13 6-3 5-12-8Z" />
      </svg>
    </span>
  )
}

function TurnClock({ endsAt, active }: { endsAt: number; active: boolean }) {
  const { t } = useText()
  const [seconds, setSeconds] = useState(() => Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)))
  useEffect(() => {
    let timer: number
    const tick = () => {
      const remaining = Math.max(0, endsAt - Date.now())
      setSeconds(Math.ceil(remaining / 1000))
      if (remaining > 0) timer = window.setTimeout(tick, remaining % 1000 || 1000)
    }
    tick()
    return () => clearTimeout(timer)
  }, [endsAt])

  return (
    <span
      role="timer"
      aria-label={t('Zbývající čas na tah', 'Time left to act')}
      className={'turn-clock' + (active && seconds <= 5 ? ' urgent' : '')}
    >
      <Timer aria-hidden="true" />
      0:{String(seconds).padStart(2, '0')}
    </span>
  )
}

export function Board(props: BoardProps) {
  const { view, game, pending } = props
  const { players, seat } = view
  const { t, money } = useText()
  const [dialog, open] = useState<'history' | 'wallet' | null>(null)
  const { round, phase, between, self, market } = game
  const buying = phase === 'buy'
  const canAct =
    !between && (buying ? game.turn === seat : self.chosen === null && self.hand.length > 0)
  const gSeat = game.players[seat]
  const waiting = paused(view) && phase !== 'finished'
  const last = game.history.at(-1)
  const complete = phase === 'finished'
  const reveal = between ? last : undefined
  const auctionKey = phase + '-' + round
  const activeName = players[game.turn]?.name
  const winningHome = buying && between ? game.players[game.turn].award : null
  const remaining = self.cash - (gSeat.award === null ? gSeat.bid : 0)
  return (
    <main
      className="board"
      data-testid="board"
      data-phase={phase}
      data-round={round}
      data-seat={seat}
    >
      {complete ? (
        <Results {...props} />
      ) : (
        <>
          <section className={'seats seats-' + players.length} aria-label={t('Hráči', 'Players')}>
            {players.map((p, i) => (
              <Seat key={p.id} me={seat === i} player={p} index={i} game={game} />
            ))}
          </section>

          <section className="table-center">
            <motion.div
              className={'table-caption' + (winningHome ? ' auction-result' : '')}
              layout="position"
              transition={{ layout: tableLayout }}
            >
              <h2 aria-live="polite">
                {reveal ? (
                  reveal.automatic ? (
                    t('Poslední prodejce', 'Last seller')
                  ) : winningHome ? (
                    <>
                      <Trophy aria-hidden="true" />
                      {game.turn === seat ? (
                        t(`Dům č. ${winningHome} je tvůj!`, `You won property ${winningHome}!`)
                      ) : (
                        <>
                          {t(`Dům č. ${winningHome} získává `, `Property ${winningHome} goes to `)}
                          <span title={activeName}>{activeName}</span>
                        </>
                      )}
                    </>
                  ) : (
                    t('Výsledek prodeje', 'Sale results')
                  )
                ) : buying ? (
                  canAct ? (
                    <YourTurn />
                  ) : (
                    t('Na tahu je ', 'Up next · ') + activeName
                  )
                ) : canAct ? (
                  t('Vyber dům k prodeji', 'Choose a property')
                ) : (
                  t('Čekáme na ostatní', 'Waiting for sellers')
                )}
              </h2>
              {!between && (
                <p>
                  {view.turnEndsAt != null && !waiting && (
                    <TurnClock
                      key={view.turnEndsAt}
                      endsAt={view.turnEndsAt}
                      active={canAct && !pending}
                    />
                  )}
                  {buying
                    ? minimumBid(game.players) === 1
                      ? canAct
                        ? t('Otevři dražbu nebo odstup.', 'Open the auction or pass.')
                        : t('Zatím bez nabídky.', 'No bids yet.')
                      : t('Nejvyšší nabídka ', 'Highest bid ') + money(minimumBid(game.players) - 1)
                    : self.chosen !== null
                      ? t('Tvá volba je zamčená.', 'Your selection is locked.')
                      : self.hand.length
                        ? t(
                            'Nejvyšší číslo získá nejvyšší šek.',
                            'The highest number wins the biggest check.',
                          )
                        : t('Všechny tvé domy jsou prodané.', 'You have sold all your properties.')}
                </p>
              )}
              {reveal?.automatic && (
                <p>
                  {t(
                    'Poslední hráč bere všechny zbývající šeky.',
                    'The last seller takes all remaining checks.',
                  )}
                </p>
              )}
            </motion.div>
            {reveal ? (
              <Reveal round={reveal} players={players} seat={seat} />
            ) : (
              <div
                key={auctionKey}
                className={'market ' + (buying ? 'homes' : 'checks') + ' count-' + market.length}
                data-testid="market"
              >
                {market.map((value, i) => (
                  <motion.div
                    key={buying ? value : i}
                    layout="position"
                    initial={{ opacity: 0, y: -16, rotate: buying ? -3 : 0 }}
                    animate={{ opacity: 1, y: 0, rotate: 0 }}
                    transition={{ duration: 0.22, delay: 0.045 * i, layout: tableLayout }}
                  >
                    {buying ? <PropertyCard value={value} /> : <Cheque value={value} />}
                  </motion.div>
                ))}
              </div>
            )}
          </section>

          <div className="dock" inert={waiting}>
            <div className="pocket">
              <button
                onClick={() => open('wallet')}
                aria-label={t('Moje karty a peníze', 'My cards and money')}
                data-testid="wallet"
              >
                <Wallet />
                <b>{money(remaining)}</b>
                <span className="pocket-homes">
                  <House />
                  {self.hand.length}
                </span>
                <ChevronRight className="caret" />
              </button>
              <button
                onClick={() => open('history')}
                aria-label={t('Historie kol', 'Round history')}
                className="ledger"
              >
                <History />
                <span>{t('Historie', 'History')}</span>
              </button>
            </div>
            {between ? (
              <div className="paper recap-action">
                <div className="progress-track">
                  <motion.div
                    initial={{ scaleX: 1 }}
                    animate={{ scaleX: 0 }}
                    transition={{ duration: buying ? 3.2 : 4.3, ease: 'linear' }}
                  />
                </div>
                {seat === 0 ? (
                  <button className="btn navy" data-testid="advance" onClick={() => session.next()}>
                    {buying && round === rules(players.length, game.mode).rounds
                      ? t('Přejít k prodeji', 'Start selling')
                      : !buying && game.checksRemaining === 0
                        ? t('Výsledky', 'Results')
                        : t('Pokračovat', 'Continue')}
                    <ArrowRight />
                  </button>
                ) : (
                  <p>{t('Za chvíli pokračujeme…', 'Next round starting shortly…')}</p>
                )}
              </div>
            ) : buying ? (
              <Auction {...props} key={auctionKey + '-' + game.turn} canAct={canAct} />
            ) : (
              <Sale game={game} key={auctionKey} pending={pending} />
            )}
          </div>
        </>
      )}
      {complete && (
        <button className="plain-text result-history" onClick={() => open('history')}>
          {t('Historie všech kol', 'All rounds')}
        </button>
      )}
      {dialog && (
        <Dialog
          title={
            dialog === 'history'
              ? t('Historie kol', 'Round history')
              : t('Moje karty a peníze', 'My cards and money')
          }
          close={() => open(null)}
        >
          {dialog === 'history' ? (
            <HistoryList view={view} game={game} />
          ) : (
            <WalletView game={game} available={remaining} />
          )}
        </Dialog>
      )}
      {waiting && <Pause view={view} />}
      <TableEffects game={game} seat={seat} paused={waiting} />
    </main>
  )
}

function Seat({
  player,
  index,
  me,
  game,
}: {
  player: Player
  index: number
  me: boolean
  game: GameView
}) {
  const { t, money } = useText()
  const p = game.players[index]
  const buying = game.phase === 'buy'
  const active = buying && game.turn === index && !game.between
  const winner = buying && game.turn === index && game.between
  const offline = player.offlineSince !== null
  let indicator
  let status: string | number
  let detail: string | undefined
  if (offline) {
    indicator = <WifiOff />
    status = 'Offline'
  } else if (buying) {
    if (p.award === null)
      status = p.bid ? money(p.bid) : active ? t('Na tahu', 'Bidding') : t('Čeká', 'Waiting')
    else if (p.award === 0) status = t('Bez domu', 'No house')
    else {
      indicator = winner ? <Trophy /> : <House />
      status = p.award
      detail = t('Dům č. ', 'Property ') + status
    }
  } else if (!p.count) status = t('Prodáno', 'Sold out')
  else if (p.ready) {
    indicator = <CircleCheck />
    status = t('Vybráno', 'Ready')
  } else {
    indicator = <House />
    status = p.count
    detail = t('Počet domů v ruce · ', 'Properties in hand · ') + status
  }
  return (
    <div
      data-seat={index}
      data-winner={winner || undefined}
      className={
        'seat' + (active ? ' active' : '') + (me ? ' me' : '') + (offline ? ' offline' : '')
      }
    >
      <Avatar index={player.avatar} bot={player.bot} />
      <div className="seat-data">
        <span className="seat-name" title={player.name}>
          <strong>{player.name}</strong>
          {me && <small>{t('ty', 'you')}</small>}
        </span>
        <span className="seat-status" title={detail}>
          {indicator}
          <span>{status}</span>
        </span>
      </div>
    </div>
  )
}

function Auction({ view, game, pending, canAct }: BoardProps & { canAct: boolean }) {
  const { t, money } = useText()
  const minimum = minimumBid(game.players)
  const mine = game.players[view.seat]
  const [offer, setOffer] = useState(minimum)
  const max = game.self.cash
  const cannotRaise = max < minimum
  if (!canAct)
    return (
      <div className="paper waiting-action">
        {mine.award !== null ? (
          <>
            <CircleCheck />
            <div>
              <strong>
                {mine.award
                  ? t('Máš dům č. ', 'You got property ') + mine.award
                  : t('Tentokrát bez domu', 'No property this time')}
              </strong>
              <p>{t('Počkej na konec dražby.', 'Wait for the auction to end.')}</p>
            </div>
          </>
        ) : (
          <>
            <AuctionGavel />
            <div>
              <strong>
                {t('Tvoje nabídka', 'Your bid')} · {money(mine.bid)}
              </strong>
              <p>
                {t('Na tahu je ', 'Waiting for ')}
                {view.players[game.turn].name}
              </p>
            </div>
          </>
        )}
      </div>
    )
  const { home, cost, refund } = auctionExit(game, view.seat)
  return (
    <section className="paper bid-panel" data-testid="auction">
      <div className="bid-controls">
        <div className="stepper">
          <button
            className="icon-btn"
            aria-label={t('Snížit nabídku', 'Lower bid')}
            disabled={pending || offer <= minimum}
            onClick={() => setOffer(offer - 1)}
          >
            <Minus />
          </button>
          <div>
            <small>{t('Nabídka', 'Bid')}</small>
            <output>{cannotRaise ? '—' : money(offer)}</output>
          </div>
          <button
            className="icon-btn"
            aria-label={t('Zvýšit nabídku', 'Raise bid')}
            disabled={pending || offer >= max}
            onClick={() => setOffer(offer + 1)}
          >
            <Plus />
          </button>
        </div>
        <button
          className="btn primary"
          data-testid="bid"
          disabled={cannotRaise || pending}
          onClick={() => session.act({ kind: 'bid', amount: offer })}
        >
          <AuctionGavel />
          {t('Přihodit', 'Bid')}
        </button>
        <button
          className="btn secondary"
          data-testid="pass"
          disabled={pending}
          onClick={() => session.act({ kind: 'pass' })}
        >
          {t('Odstoupit', 'Pass')}
        </button>
      </div>
      <div className="bid-info">
        <span>
          {cannotRaise
            ? t('Na vyšší nabídku nemáš dost peněz.', 'You can’t afford a higher bid.')
            : t('Přidáš ', 'Add ') +
              money(offer - mine.bid) +
              t(' · zbude ', ' · left ') +
              money(max - offer)}
        </span>
        <span data-testid="pass-info">
          {home === 0
            ? t('Odstoupíš bez domu', 'Pass without a property') +
              (mine.bid ? t(' · vrátí se ti ', ' · full refund ') + money(refund) : '')
            : t('Odstoupení · dům č. ', 'Passing · property ') +
              home +
              (mine.bid > 0
                ? t(' · zaplatíš ', ' · cost ') +
                  money(cost) +
                  t(', zpět ', ', refund ') +
                  money(refund)
                : t(' zdarma', ' for free'))}
        </span>
      </div>
    </section>
  )
}

function Sale({ game, pending }: { game: GameView; pending: boolean }) {
  const { t } = useText()
  const { hand, chosen } = game.self
  const [selected, select] = useState<number | null>(null)
  const active = chosen ?? selected
  if (!hand.length)
    return (
      <div className="paper waiting-action">
        <Check />
        {t(
          'Tvé domy jsou prodané. Ostatní ještě hrají.',
          'You’ve sold out. Others are still playing.',
        )}
      </div>
    )
  return (
    <section className="sale-panel" data-testid="sale">
      <div className={'hand count-' + hand.length}>
        {hand.map((value) => (
          <button
            key={value}
            type="button"
            className="hand-card"
            aria-pressed={active === value}
            disabled={chosen !== null || pending}
            data-testid="hand-card"
            onClick={() => {
              if (value !== active) playSound('slide')
              select(value)
            }}
          >
            <PropertyCard value={value} locked={chosen === value} />
            {active === value && (
              <span className="chosen-mark">{chosen ? <LockKeyhole /> : <Check />}</span>
            )}
          </button>
        ))}
      </div>
      <button
        className="btn primary"
        disabled={!selected || chosen !== null || pending}
        data-testid="sell"
        onClick={() => selected && session.act({ kind: 'sell', home: selected })}
      >
        {chosen !== null ? (
          <>
            <LockKeyhole />
            {t('Potvrzeno', 'Locked in')} · {chosen}
          </>
        ) : (
          <>
            <Check />
            {active
              ? t('Prodat dům č. ', 'Sell property ') + active
              : t('Potvrdit prodej', 'Confirm sale')}
          </>
        )}
      </button>
    </section>
  )
}

function Reveal({ round, players, seat }: { round: Round; players: Player[]; seat: number }) {
  const { t, money } = useText()
  const reduced = useReducedMotion()
  return (
    <div className={'market reveal count-' + round.trades.length} data-testid="reveal">
      {[...round.trades].reverse().map(({ seat: i, home, amount }, j) => (
        <motion.div
          key={i + '-' + home}
          className={'trade' + (seat === i ? ' own' : '')}
          initial={reduced ? false : { rotateY: 80, opacity: 0 }}
          animate={{ rotateY: 0, opacity: 1 }}
          transition={{
            delay: round.phase === 'buy' ? 0.59 - j * 0.055 : j * 0.06,
            duration: 0.26,
          }}
        >
          <div className="sold-name">{seat === i ? t('Ty', 'You') : players[i].name}</div>
          {home ? (
            <PropertyCard value={home} />
          ) : (
            <div className="no-home">{t('Bez domu', 'No property')}</div>
          )}
          <strong
            className="trade-amount"
            data-payout={round.phase === 'sell' ? amount : undefined}
            title={round.phase === 'sell' && !amount ? t('Neplatný šek', 'Void check') : undefined}
          >
            {amount === 0 ? '' : round.phase === 'sell' ? '+' : '−'}
            {money(amount)}
          </strong>
        </motion.div>
      ))}
    </div>
  )
}

function WalletView({ game, available }: { game: GameView; available: number }) {
  const { t, money } = useText()
  const { hand, checks, cash } = game.self
  return (
    <div className="wallet-view">
      <div className="wallet-balance">
        <div>
          <h3>
            {t('Volné peníze', 'Available cash')} · {money(available)}
          </h3>
          {cash > available && (
            <p>
              {t('V dražbě', 'Committed')} · {money(cash - available)}
            </p>
          )}
        </div>
        <Bills count={available} />
      </div>
      <h3>
        {t('Nemovitosti', 'Properties')} · {hand.length}
      </h3>
      {hand.length ? (
        <div className="collection">
          {hand.map((n) => (
            <PropertyCard key={n} value={n} />
          ))}
        </div>
      ) : (
        <p className="help">
          {game.phase === 'buy'
            ? t('Tady uvidíš domy, které vydražíš.', 'The properties you buy will appear here.')
            : t('Žádné domy k prodeji.', 'No properties left to sell.')}
        </p>
      )}
      {checks.length > 0 && (
        <>
          <h3>
            {t('Šeky', 'Checks')} · {money(checks.reduce((sum, c) => sum + c, 0))}
          </h3>
          <div className="check-list">
            {checks.map((value, i) => (
              <span key={i}>{money(value)}</span>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function HistoryList({ view, game }: { view: TableView; game: GameView }) {
  const { t, money } = useText()
  return (
    <div className="history-list">
      {game.history.length === 0 && (
        <p>
          {t(
            'Po první dražbě tady najdeš výsledky.',
            'Your first auction result will appear here.',
          )}
        </p>
      )}
      {[...game.history].reverse().map((r) => (
        <section key={r.phase + r.round}>
          <h3>
            {r.phase === 'buy' ? t('Dražba', 'Auction') : t('Prodej', 'Sale')} · {r.round}
          </h3>
          {r.trades.map((item) => (
            <div key={item.seat + '-' + item.home}>
              <strong>{view.players[item.seat].name}</strong>
              <span>
                <House size={16} /> {item.home || '—'}
              </span>
              <b>{money(item.amount)}</b>
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}

function Results({ view, game }: BoardProps) {
  const { t, money } = useText()
  const winners = game.standings!.filter((p) => p.rank === 1)
  const solo = view.code === 'solo'
  const ready = view.players.filter((p) => !p.id.startsWith('stand-in-'))
  const canRematch = ready.length >= 3 && !paused(view)
  return (
    <section className="results paper" data-testid="results">
      <Trophy size={52} fill="var(--gold)" />
      <h2>
        {winners.length > 1
          ? t('Společné vítězství', 'Shared victory')
          : winners[0].seat === view.seat
            ? t('Vyhráváš!', 'You win!')
            : t('Vítězí ', 'Winner · ') + view.players[winners[0].seat].name}
      </h2>
      <table>
        <thead>
          <tr>
            <th>{t('Hráč', 'Player')}</th>
            <th>{t('Hotovost', 'Bills')}</th>
            <th>{t('Šeky', 'Checks')}</th>
            <th>{t('Celkem', 'Total')}</th>
          </tr>
        </thead>
        <tbody>
          {game.standings!.map(({ seat, rank, total, cash, checks }) => (
            <tr key={seat} className={rank === 1 ? 'winner' : ''} data-testid="score">
              <th>
                <div>
                  <b>{rank}.</b>
                  <Avatar index={view.players[seat].avatar} bot={view.players[seat].bot} />
                  <span>{view.players[seat].name}</span>
                </div>
              </th>
              <td>{money(cash)}</td>
              <td>{money(checks)}</td>
              <td>
                <strong>{money(total)}</strong>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="help">
        {t('Při shodě rozhoduje vyšší hotovost.', 'Unspent bills break ties.')}
      </p>
      <div className="result-actions">
        {view.seat === 0 ? (
          <>
            {canRematch && (
              <button
                className="btn primary"
                data-testid="rematch"
                onClick={() => session.lobby(true)}
              >
                <RotateCcw />
                {t('Odveta', 'Rematch')}
              </button>
            )}
            <button
              className={canRematch ? 'btn secondary' : 'btn primary'}
              onClick={() => (solo ? session.leave() : session.lobby())}
            >
              {solo ? t('Hlavní menu', 'Main menu') : t('Zpět do místnosti', 'Back to room')}
            </button>
          </>
        ) : (
          <>
            <p>{t('Odvetu může spustit hostitel.', 'The host can start a rematch.')}</p>
            <button className="btn secondary" onClick={() => session.leave()}>
              {t('Odejít', 'Leave')}
            </button>
          </>
        )}
      </div>
    </section>
  )
}

function Pause({ view }: { view: TableView }) {
  const { t } = useText()
  const [now, setNow] = useState(Date.now())
  const [confirm, setConfirm] = useState<string | null>(null)
  const missing = view.players.filter((p) => p.offlineSince !== null)
  const absent = missing.find((p) => p.id === confirm)
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(interval)
  }, [])
  return (
    <div className="pause">
      <div className="paper loading">
        <WifiOff size={36} />
        <h2>{t('Hra je pozastavená', 'Game paused')}</h2>
        {missing.map((p) => {
          const remaining = Math.max(0, Math.ceil((p.offlineSince! + GUEST_WAIT - now) / 1000))
          return (
            <div key={p.id}>
              <p>
                {t('Čekáme na hráče ', 'Waiting for ')}
                <b>{p.name}</b>
              </p>
              {view.seat === 0 &&
                (remaining ? (
                  <p className="help">
                    {t('Možnost záskoku za ', 'Bot available in ')}
                    {remaining} s
                  </p>
                ) : (
                  <button className="btn navy" onClick={() => setConfirm(p.id)}>
                    <Bot />
                    {t('Nahradit do konce hry', 'Replace until game ends')}
                  </button>
                ))}
            </div>
          )
        })}
        {view.seat === 0 && (
          <button className="plain-text" onClick={() => setConfirm('end')}>
            {t('Ukončit partii a vrátit se do místnosti', 'End game and return to room')}
          </button>
        )}
      </div>
      {(confirm === 'end' || absent) && (
        <Dialog
          title={
            absent
              ? t('Předat místo botovi?', 'Let a bot take over?')
              : t('Ukončit partii?', 'End this game?')
          }
          close={() => setConfirm(null)}
        >
          <div className="exit-content">
            <p>
              {absent
                ? t('Místo hráče ', 'A bot will play for ') +
                  absent.name +
                  t(
                    ' převezme bot. Hráč už se do této partie nevrátí.',
                    ' for the rest of the game. They cannot rejoin this match.',
                  )
                : t(
                    'Všichni se vrátíte do místnosti. Rozehranou partii už nepůjde obnovit.',
                    'Everyone will return to the room. Progress in this game will be lost.',
                  )}
            </p>
            <div className="confirm-row">
              <button className="btn secondary" onClick={() => setConfirm(null)}>
                {t('Zrušit', 'Cancel')}
              </button>
              <button
                className="btn primary"
                data-testid="confirm-pause"
                onClick={() => {
                  if (absent) session.remove(absent.id)
                  else session.lobby()
                  setConfirm(null)
                }}
              >
                {absent ? t('Nahradit', 'Replace') : t('Ukončit', 'End game')}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  )
}
