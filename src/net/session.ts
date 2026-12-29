import { chooseMove } from '../game/bot'
import { advance, play } from '../game/engine'
import type { Mode, Move } from '../game/engine'
import {
  addBot,
  backToLobby,
  createTable,
  disconnect,
  expireTurn,
  join,
  makePlayer,
  needsMove,
  paused,
  pauseTurn,
  project,
  removeOrReplace,
  start,
  submit,
  syncTurnClock,
} from '../game/table'
import type { Command, Table, TableView } from '../game/table'
import { HOST, HOST_WAIT } from './constants'
import { command, identity } from './protocol'
import type { Failure, GameMessage, PeerInfo, Profile, Ticket } from './protocol'
import {
  forgetRecent,
  loadSave,
  locationCode,
  markRecent,
  openAt,
  preference,
  remember,
  writeSave,
} from './save'
import { Transport } from './transport'
import { applyTurn, turnUpdate } from './updates'
import type { Route } from './transport'

type Status = 'home' | 'connecting' | 'online' | 'retry' | 'waiting'
type Receipt = { peer: string; accepted: string }
interface Snapshot {
  status: Status
  view: TableView | null
  routes: Record<string, Route>
  pending: boolean
  error?: Failure | 'stale' | 'timeout'
  deadline?: number
  inviteCode?: string
}

const fresh = (): Snapshot => ({ view: null, status: 'home', routes: {}, pending: false })
const solo = 'solo'

// Guests' wall clocks may differ from the host's. Only the host adjudicates
// the deadline, guests count down the remaining time at transmission.
function localView(view: TableView, sentAt: number): TableView {
  if (view.turnEndsAt == null) return view
  return { ...view, turnEndsAt: Date.now() + (view.turnEndsAt - sentAt) }
}

export const defaultProfile = (): Profile => ({
  name: preference('name'),
  avatar: Number(preference('avatar', '0')) || 0,
})

export class Session {
  private snapshot: Snapshot = fresh()
  private subs = new Set<() => void>()
  private table?: Table
  private profile = defaultProfile()
  private ticket?: Ticket
  private network?: Transport
  private timer?: number
  private pending?: Command
  private ackTimer?: number
  private initialized = false
  private sequence = 0
  private sentViews = new Map<string, TableView>()
  private acked = new Map<string, Pick<Command, 'id' | 'match' | 'revision'>>()
  private lastLock?: boolean
  private generation = 0

  subscribe = (cb: () => void) => {
    this.subs.add(cb)
    return () => {
      this.subs.delete(cb)
    }
  }
  read = () => this.snapshot

  private update(patch: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...patch }
    this.subs.forEach((cb) => cb())
  }

  init() {
    if (this.initialized) return
    this.initialized = true
    window.addEventListener('hashchange', () => {
      if (this.snapshot.status === 'home') {
        if (locationCode()) void this.resume(locationCode())
        else this.dismiss()
      } else {
        const code = this.ticket?.code ?? this.table?.code
        if (code) openAt(code)
      }
    })
    window.addEventListener('pagehide', () => {
      const code = this.ticket?.code ?? this.table?.code
      if (code) markRecent(code)
    })
    if (locationCode()) void this.resume(locationCode())
  }

  async resume(code: string, joinIfNew = false) {
    if (!code || this.snapshot.status !== 'home') return
    this.update({ status: 'connecting', error: undefined })
    const generation = this.generation
    const save = await loadSave(code).catch(() => undefined)
    if (this.generation !== generation) return
    if (!save || (save.ticket?.code && save.ticket.code !== code)) {
      if (joinIfNew) return this.connect(code)
      this.update({ status: 'home', inviteCode: code === solo ? undefined : code })
      return
    }
    this.table = save.table
    this.profile = save.profile
    this.ticket = save.ticket
    if (code === solo && this.table) {
      openAt(solo)
      this.update({ status: 'online' })
      this.publish()
    } else if (save.ticket && (save.ticket.id !== HOST || this.table)) {
      this.connect(code)
    } else this.fail('expired')
  }

  enter(
    profile: Profile,
    action: 'create' | 'join' | 'solo',
    code?: string,
    mode: Mode = 'classic',
    total = 3,
  ) {
    if (this.snapshot.status !== 'home') return
    const valid = identity.safeParse(profile)
    if (!valid.success || (action === 'join' && !/^\d{6}$/.test(code ?? ''))) {
      this.update({ error: 'invalid' })
      return
    }
    this.profile = valid.data
    remember('name', this.profile.name)
    remember('avatar', String(this.profile.avatar))
    this.update({ ...fresh(), error: undefined, inviteCode: undefined })
    if (action === 'solo') {
      this.table = createTable(solo, this.profile.name, this.profile.avatar, mode)
      for (let i = 1; i < Math.min(6, Math.max(3, total)); i++) addBot(this.table)
      start(this.table)
      this.update({ status: 'online' })
      openAt(solo)
      this.publish()
    } else if (action === 'join' && code) {
      // Re-entering the code manually should reclaim the same private seat.
      void this.resume(code, true)
    } else {
      this.update({ status: 'connecting' })
      this.connect()
    }
  }

  private connect(code?: string) {
    this.network = new Transport(
      this.profile,
      {
        welcome: (ticket, remaining) => {
          this.ticket = ticket
          this.lastLock = undefined
          openAt(ticket.code)
          if (ticket.id === HOST) {
            this.table ??= createTable(ticket.code, this.profile.name, this.profile.avatar)
            for (const player of this.table.players) {
              if (player.id !== HOST) disconnect(this.table, player.id)
            }
            this.update({ status: 'online', deadline: undefined, routes: {} })
            this.publish()
          } else {
            this.save()
            this.update({
              status: remaining === null ? 'connecting' : 'waiting',
              deadline: remaining === null ? undefined : Date.now() + remaining,
            })
          }
        },
        ready: (peer, route) => this.ready(peer, route),
        lost: (id, permanent) => {
          const routes = { ...this.snapshot.routes }
          delete routes[id]
          this.clearPending()
          this.update({ routes })
          if (this.table) {
            if (permanent && !this.table.game) removeOrReplace(this.table, id)
            else disconnect(this.table, id)
            this.publish()
          } else this.update({ status: 'waiting', deadline: Date.now() + HOST_WAIT })
        },
        interrupted: () => {
          clearTimeout(this.timer)
          if (this.table) pauseTurn(this.table)
          this.clearPending()
          this.update({ status: 'retry', routes: {} })
        },
        message: (peer, message) => this.receive(peer, message),
        failed: (reason) => this.fail(reason),
      },
      code,
      this.ticket,
    )
    this.network.connect()
  }

  private ready(peer: PeerInfo, route: Route) {
    this.update({ routes: { ...this.snapshot.routes, [peer.id]: route } })
    if (!this.table) {
      // The channel may close after send() accepted the bytes but before
      // the host got them, or before its receipt arrived. The host can
      // identify either case from the original command and revision.
      if (route === 'relay' && peer.id === HOST && this.pending)
        this.network?.send(HOST, { type: 'play', command: this.pending })
      return
    }
    const t = this.table
    const current = t.players.find((p) => p.id === peer.id)
    if (current && current.offlineSince === null) {
      this.sendViews({ only: peer.id })
      return
    }
    const used = t.players.some((p) => p.avatar === peer.avatar)
    const free = [0, 1, 2, 3, 4, 5].find((a) => t.players.every((p) => p.avatar !== a))
    if (!join(t, makePlayer(peer.id, peer.name, used && free !== undefined ? free : peer.avatar))) {
      this.network?.remove(peer.id, t.game ? 'started' : 'full')
      return
    }
    this.publish()
  }

  private sendViews({
    change,
    receipt,
    only,
  }: {
    change?: 'full' | 'turn'
    receipt?: Receipt
    only?: string
  }) {
    const t = this.table
    if (!t || !this.network) return
    const sentAt = Date.now()
    const updates = []
    for (const { id, bot, offlineSince } of t.players) {
      if (bot || id === HOST || offlineSince !== null || (only && id !== only)) continue
      const view = project(t, id)
      const accepted = receipt?.peer === id ? receipt.accepted : undefined
      const message: GameMessage =
        change === 'turn'
          ? { ...turnUpdate(view, sentAt, this.sentViews.get(id)), accepted }
          : { type: 'state', view, sentAt }
      updates.push({ id, view, message })
    }
    for (const { id, view } of this.network.sendViews(updates)) this.sentViews.set(id, view)
  }

  private receive(id: string, message: GameMessage) {
    if (this.table) {
      if (message.type === 'sync') this.sendViews({ only: id })
      if (message.type !== 'play') return
      const parsed = command.safeParse(message.command)
      if (!parsed.success) return
      const action = parsed.data
      // Counters can restart on reload. Every accepted move advances the
      // revision, so a new move at a restored seat cannot alias an old one.
      const last = this.acked.get(id)
      const duplicate =
        last?.id === action.id && last.match === action.match && last.revision === action.revision
      const ok = duplicate || submit(this.table, id, action)
      if (ok && !duplicate) {
        this.acked.set(id, { id: action.id, match: action.match, revision: action.revision })
        this.publish('turn', { peer: id, accepted: action.id })
      } else {
        this.sendViews({ only: id })
        this.network?.send(id, { type: 'ack', id: action.id, ok })
      }
    } else if (id === HOST) {
      const current = this.snapshot.view
      if (message.type === 'turn') {
        // A fallback snapshot can precede the receipt for the same revision.
        if (message.accepted && message.accepted === this.pending?.id) this.clearPending()
        if (current && message.revision <= current.revision) return
        const view = applyTurn(current, message, Date.now())
        if (view) this.update({ view })
        else this.network?.send(HOST, { type: 'sync' })
      } else if (message.type === 'state' && message.view?.code === this.ticket?.code) {
        if (
          this.snapshot.status === 'online' &&
          current &&
          message.view.revision < current.revision
        )
          return
        this.update({
          view: localView(message.view, message.sentAt),
          status: 'online',
          deadline: undefined,
        })
      } else if (message.type === 'ack' && message.id === this.pending?.id) {
        this.clearPending()
        if (!message.ok) this.update({ error: 'stale' })
      }
    }
  }

  private save() {
    const code = this.ticket?.code ?? this.table?.code
    if (!code) return
    markRecent(code)
    const generation = this.generation
    void writeSave(code, { table: this.table, ticket: this.ticket, profile: this.profile }).catch(
      () => {
        if (generation === this.generation) this.update({ error: 'storage' })
      },
    )
  }

  private publish(change: 'full' | 'turn' = 'full', receipt?: Receipt) {
    const t = this.table
    if (!t) return
    // Roster changes, rematches and reconnects replace every baseline.
    if (change === 'full') this.sentViews.clear()
    t.revision++
    syncTurnClock(t)
    if (!t.game?.between) t.revealAt = null
    else if (!t.revealAt) t.revealAt = Date.now() + (t.game.phase === 'buy' ? 3200 : 4300)
    this.save()
    if (this.network && this.lastLock !== !!t.game) {
      this.lastLock = !!t.game
      this.network.lock(this.lastLock)
    }
    this.sendViews({ change, receipt })
    this.update({ view: project(t, HOST) })
    this.schedule()
  }

  private schedule() {
    clearTimeout(this.timer)
    const t = this.table
    const g = t?.game
    if (!t || !g || paused(t) || g.phase === 'finished' || this.snapshot.status !== 'online') return
    if (g.between) {
      this.timer = window.setTimeout(
        () => this.next(),
        Math.max(300, (t.revealAt ?? 0) - Date.now()),
      )
      return
    }
    // Render bot turns separately so each action is visible to the table.
    const seat = t.players.findIndex((p, i) => p.bot && needsMove(g, i))
    const botDelay = seat < 0 ? Infinity : g.phase === 'buy' ? 750 : 450
    const remaining = t.turnEndsAt == null ? Infinity : Math.max(0, t.turnEndsAt - Date.now())
    const delay = Math.min(botDelay, remaining)
    if (!Number.isFinite(delay)) return
    this.timer = window.setTimeout(() => {
      if (expireTurn(t)) return this.publish('turn')
      if (seat < 0) return this.schedule()
      const view = project(t, t.players[seat].id)
      const action = chooseMove(view.game!, seat)
      if (action && play(g, seat, action)) this.publish('turn')
    }, delay)
  }

  private clearPending() {
    this.pending = undefined
    clearTimeout(this.ackTimer)
    if (this.snapshot.pending) this.update({ pending: false })
  }

  act(move: Move) {
    const { view, status, pending } = this.snapshot
    if (status !== 'online' || !view?.game || pending || paused(view)) return
    const cmd: Command = {
      id: String(++this.sequence),
      match: view.match,
      revision: view.revision,
      round: view.game.round,
      move,
    }
    if (this.table) {
      if (submit(this.table, HOST, cmd)) this.publish('turn')
    } else if (this.network?.send(HOST, { type: 'play', command: cmd })) {
      this.pending = cmd
      this.update({ pending: true })
      this.ackTimer = window.setTimeout(() => {
        this.clearPending()
        this.network?.send(HOST, { type: 'sync' })
        this.update({ error: 'timeout' })
      }, 6500)
    }
  }

  next() {
    const t = this.table
    if (t?.game && !paused(t) && advance(t.game)) {
      t.revealAt = null
      this.publish('turn')
    }
  }

  setMode(mode: Mode) {
    if (!this.table || this.table.game) return
    this.table.mode = mode
    this.publish()
  }
  bot() {
    if (this.table && addBot(this.table)) this.publish()
  }
  remove(id: string) {
    if (this.table && removeOrReplace(this.table, id)) {
      this.network?.remove(id)
      const routes = { ...this.snapshot.routes }
      delete routes[id]
      this.update({ routes })
      this.acked.delete(id)
      this.publish()
    }
  }
  start() {
    if (this.table && start(this.table)) this.publish()
  }
  lobby(restart = false) {
    if (!this.table) return
    backToLobby(this.table)
    if (restart) start(this.table)
    this.publish()
  }
  dismiss() {
    this.update({ error: undefined, inviteCode: undefined })
  }
  private fail(reason: Failure) {
    this.close(false, reason)
  }
  leave() {
    this.close(true)
  }
  private close(leave: boolean, error?: Failure) {
    this.generation++
    this.clearPending()
    clearTimeout(this.timer)
    this.network?.stop(leave)
    const code = this.table?.code ?? this.ticket?.code
    if (code && error !== 'duplicate' && error !== 'unavailable' && error !== 'busy') {
      forgetRecent(code)
      void writeSave(code).catch(() => {})
    }
    this.network = undefined
    this.table = undefined
    this.ticket = undefined
    this.lastLock = undefined
    this.acked.clear()
    this.sentViews.clear()
    openAt('')
    this.update({ ...fresh(), error, deadline: undefined, inviteCode: undefined })
  }
}

export const session = new Session()
