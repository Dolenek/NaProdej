import { HOST, HOST_WAIT } from './constants'
import { decode, encode } from './codec'
import { addressed, FALLBACK, groupFrames, MAX_FRAME, SIGNAL, unpack } from './frames'
import { decodeSignal, encodeSignal } from './signals'
import type { Signal } from './signals'
import { VERSION, protocolPath } from './protocol'
import type { Packet } from './packets'
import type { Failure, GameMessage, Notification, PeerInfo, Profile, Ticket } from './protocol'

export type Route = 'direct' | 'relay'
interface Handlers {
  welcome: (ticket: Ticket, hostRemaining: number | null) => void
  ready: (peer: PeerInfo, route: Route) => void
  lost: (peerId: string, permanent: boolean) => void
  message: (peerId: string, message: GameMessage) => void
  interrupted: () => void
  failed: (reason: Failure) => void
}

interface Pair {
  peer: PeerInfo
  rtc?: RTCPeerConnection
  channel?: RTCDataChannel
  candidates: RTCIceCandidateInit[]
  timeout?: number
  route?: Route
}

/** One socket per person for presence/signaling. Each guest negotiates just
 * one data channel, to the host. A failing pair can switch to relay alone. */
export class Transport {
  private socket?: WebSocket
  private ticket?: Ticket
  private code?: string
  private profile: Profile
  private handlers: Handlers
  private connections = new Map<string, Pair>()
  private stun: string[] = []
  private stopped = false
  private retry?: number
  private disconnectedAt: number | null = null
  private retries = 0

  constructor(profile: Profile, handlers: Handlers, code?: string, ticket?: Ticket) {
    this.profile = profile
    this.handlers = handlers
    this.code = code
    this.ticket = ticket
  }

  connect() {
    if (this.stopped) return
    const url = new URL(protocolPath, location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = new WebSocket(url)
    ws.binaryType = 'arraybuffer'
    this.socket = ws
    const timeout = window.setTimeout(() => ws.close(), 12000)
    ws.onopen = () =>
      this.post({
        op: 'open',
        version: VERSION,
        profile: this.profile,
        code: this.ticket?.code ?? this.code,
        token: this.ticket?.token,
      })
    ws.onmessage = (event) => {
      if (this.stopped || ws !== this.socket) return
      if (event.data instanceof ArrayBuffer) {
        const frame = unpack(new Uint8Array(event.data), this.ticket?.id === HOST)
        if (!frame) return
        const pair = this.connections.get(frame.id)
        if (!pair) return
        if (frame.data[0] === FALLBACK) this.relay(pair, false)
        else if (frame.data[0] === SIGNAL) void this.signal(pair, frame.data)
        else if (pair.route === 'relay') this.receive(pair, frame.data)
        return
      }
      const packet: Notification = JSON.parse(event.data)
      if (packet.op === 'welcome') {
        clearTimeout(timeout)
        this.disconnectedAt = null
        this.retries = 0
        this.ticket = packet.ticket
        this.stun = packet.stun
        this.handlers.welcome(this.ticket, packet.hostRemaining)
        for (const peer of packet.peers) this.pair(peer)
      } else if (packet.op === 'joined') {
        this.pair(packet.peer)
      } else if (packet.op === 'left') {
        this.drop(packet.id)
        this.handlers.lost(packet.id, packet.permanent)
      } else if (packet.op === 'error') {
        this.stop(false)
        this.handlers.failed(packet.reason)
      }
    }
    ws.onclose = () => {
      clearTimeout(timeout)
      if (this.stopped || ws !== this.socket) return
      for (const id of this.connections.keys()) this.drop(id)
      this.disconnectedAt ??= Date.now()
      if ((!this.ticket && this.retries >= 2) || Date.now() - this.disconnectedAt >= HOST_WAIT) {
        this.stop(false)
        this.handlers.failed('unavailable')
        return
      }
      this.handlers.interrupted()
      this.retry = window.setTimeout(
        () => this.connect(),
        Math.min(500 * 2 ** this.retries++, 5000),
      )
    }
  }

  private post(packet: Packet) {
    if (this.socket?.readyState !== WebSocket.OPEN) return false
    this.socket.send(JSON.stringify(packet))
    return true
  }

  lock(locked: boolean) {
    this.post({ op: 'lock', locked })
  }
  remove(id: string, reason: 'removed' | 'full' | 'started' = 'removed') {
    this.post({ op: 'remove', id, reason })
    this.drop(id)
  }

  stop(leave: boolean) {
    this.stopped = true
    clearTimeout(this.retry)
    if (leave) this.post({ op: 'leave' })
    for (const id of this.connections.keys()) this.drop(id)
    this.socket?.close()
  }

  private drop(id: string) {
    const pair = this.connections.get(id)
    if (!pair) return
    this.connections.delete(id)
    clearTimeout(pair.timeout)
    pair.rtc?.close()
  }

  private current(pair: Pair) {
    return this.connections.get(pair.peer.id) === pair
  }

  private activate(pair: Pair, route: Route) {
    if (!this.current(pair) || pair.route === route) return
    clearTimeout(pair.timeout)
    pair.route = route
    // The host sends a full view on every activation, including fallback.
    this.handlers.ready(pair.peer, route)
  }

  private relay(pair: Pair, notify = true) {
    if (!this.current(pair) || pair.route === 'relay') return
    if (notify) this.forward(pair.peer.id, Uint8Array.of(FALLBACK))
    this.activate(pair, 'relay')
    pair.rtc?.close()
  }

  private bind(pair: Pair, channel: RTCDataChannel) {
    pair.channel = channel
    channel.binaryType = 'arraybuffer'
    channel.onopen = () => {
      if (!pair.route) this.activate(pair, 'direct')
    }
    channel.onmessage = (e) => {
      if (!pair.route) this.activate(pair, 'direct')
      if (pair.route === 'direct' && e.data instanceof ArrayBuffer)
        this.receive(pair, new Uint8Array(e.data))
    }
    channel.onerror = channel.onclose = () => this.relay(pair)
    if (channel.readyState === 'open' && !pair.route) this.activate(pair, 'direct')
  }

  private pair(peer: PeerInfo) {
    this.drop(peer.id)
    const pair: Pair = { peer, candidates: [] }
    this.connections.set(peer.id, pair)
    pair.timeout = window.setTimeout(() => this.relay(pair), 5500)
    try {
      const pc = new RTCPeerConnection({ iceServers: this.stun.map((urls) => ({ urls })) })
      pair.rtc = pc
      pc.onconnectionstatechange = () => {
        if (['failed', 'disconnected', 'closed'].includes(pc.connectionState)) this.relay(pair)
      }
      pc.onicecandidate = (event) => {
        if (event.candidate) this.sendSignal(pair, { ice: event.candidate.toJSON() })
      }
      if (peer.id === HOST) pc.ondatachannel = (e) => this.bind(pair, e.channel)
      else {
        this.bind(pair, pc.createDataChannel('naprodej', { ordered: true }))
        void this.describe(pair).catch(() => this.relay(pair))
      }
    } catch {
      this.relay(pair)
    }
  }

  private sendSignal(pair: Pair, signal: Signal) {
    if (!this.current(pair) || pair.route === 'relay') return
    const data = encodeSignal(signal)
    if (data.length > MAX_FRAME) this.relay(pair)
    else this.forward(pair.peer.id, data)
  }

  private async describe(pair: Pair) {
    const rtc = pair.rtc!
    await rtc.setLocalDescription()
    this.sendSignal(pair, { description: rtc.localDescription!.toJSON() })
  }

  private async signal(pair: Pair, data: Uint8Array) {
    const rtc = pair.rtc
    if (!rtc || pair.route === 'relay') return
    try {
      const signal = decodeSignal(data)
      if ('description' in signal) {
        const { description } = signal
        if (description.type !== (pair.peer.id === HOST ? 'offer' : 'answer')) return
        await rtc.setRemoteDescription(description)
        for (const c of pair.candidates.splice(0)) await rtc.addIceCandidate(c)
        if (description.type === 'offer') await this.describe(pair)
      } else if (rtc.remoteDescription) {
        await rtc.addIceCandidate(signal.ice)
      } else if (pair.candidates.length < 64) pair.candidates.push(signal.ice)
    } catch {
      this.relay(pair)
    }
  }

  private receive(pair: Pair, data: Uint8Array) {
    if (!this.current(pair) || data.length > MAX_FRAME) return
    let message: GameMessage
    try {
      message = decode(data)
    } catch {
      return
    }
    this.handlers.message(pair.peer.id, message)
  }

  // Synchronous fan-out of a single host revision. Never wait for another
  // turn or combine messages across routes, sessions or connections.
  sendViews<T extends { id: string; message: GameMessage }>(updates: T[]) {
    const relayed: T[] = []
    const sent: T[] = []
    for (const update of updates) {
      if (this.connections.get(update.id)?.route === 'relay') relayed.push(update)
      else if (this.send(update.id, update.message)) sent.push(update)
    }
    if (relayed.length && this.socket?.readyState === WebSocket.OPEN) {
      const packets = relayed.map(({ id, message }) => ({ id, data: encode(message) }))
      for (const frame of groupFrames(packets)) this.socket.send(frame)
      sent.push(...relayed)
    }
    return sent
  }

  send(id: string, message: GameMessage) {
    const pair = this.connections.get(id)
    if (!pair?.route) return false
    const data = encode(message)
    if (pair.route === 'direct') {
      try {
        if (pair.channel?.readyState === 'open') {
          pair.channel.send(data)
          return true
        }
      } catch {
        /* transfer over the WebSocket below */
      }
      this.relay(pair)
    }
    return this.forward(id, data)
  }

  private forward(id: string, data: Uint8Array<ArrayBuffer>) {
    if (this.socket?.readyState !== WebSocket.OPEN) return false
    this.socket.send(id === HOST ? data : addressed(id, data))
    return true
  }
}
