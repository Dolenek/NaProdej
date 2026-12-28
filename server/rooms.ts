import type { Server } from 'node:http'
import { randomBytes, randomInt } from 'node:crypto'
import { WebSocket, WebSocketServer } from 'ws'
import { HOST, HOST_WAIT, MAX_SEATS } from '../src/net/constants.ts'
import { incoming, protocolPath, VERSION } from '../src/net/protocol.ts'
import type { Failure, Notification, Packet, PeerInfo } from '../src/net/protocol.ts'

interface Member {
  info: PeerInfo
  token: string
  socket?: WebSocket
}

interface Room {
  code: string
  host: Member
  members: Map<string, Member>
  nextId: number
  locked: boolean
  expires: number | null
}

function send(socket: WebSocket | undefined, message: Notification | Buffer) {
  if (socket?.readyState !== WebSocket.OPEN) return
  if (socket.bufferedAmount > 512 * 1024) return socket.terminate()
  socket.send(Buffer.isBuffer(message) ? message : JSON.stringify(message))
}

function reject(socket: WebSocket | undefined, reason: Failure) {
  send(socket, { op: 'error', reason })
  socket?.close(4000, reason)
}

function newMember(id: string, profile: Pick<PeerInfo, 'name' | 'avatar'>): Member {
  return { info: { ...profile, id }, token: randomBytes(24).toString('hex') }
}

export function attachRooms(server: Server, options: { hostWait?: number; stun?: string[] } = {}) {
  const rooms = new Map<string, Room>()
  const wss = new WebSocketServer({ noServer: true, maxPayload: 32768, perMessageDeflate: false })
  const hostWait = options.hostWait ?? HOST_WAIT
  const stun =
    options.stun ??
    (process.env.STUN_URLS ?? 'stun:stun.l.google.com:19302')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^stuns?:/.test(s))
  const awaitingPong = new Set<WebSocket>()
  const attempts = new Map<string, { count: number; until: number }>()

  server.on('upgrade', (req, socket, head) => {
    if (req.url !== protocolPath) return
    const origin = req.headers.origin
    // Browser connections must be same-origin. Reverse proxies pass through Host.
    if (
      !origin ||
      !['https://' + req.headers.host, 'http://' + req.headers.host].includes(origin) ||
      wss.clients.size >= 1200
    ) {
      socket.destroy()
      return
    }
    const key = req.socket.remoteAddress ?? 'unknown'
    const now = Date.now()
    const previous = attempts.get(key)
    const limit = previous && previous.until > now ? previous : { count: 0, until: now + 60_000 }
    attempts.set(key, limit)
    if (++limit.count > 180) {
      socket.destroy()
      return
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
  })

  function close(room: Room) {
    rooms.delete(room.code)
    for (const member of room.members.values()) reject(member.socket, 'closed')
    room.members.clear()
  }

  function open(ws: WebSocket, packet: Extract<Packet, { op: 'open' }>) {
    if (packet.version !== VERSION) {
      reject(ws, 'version')
      return
    }
    let room: Room
    let member: Member
    if (!packet.code) {
      if (packet.token || rooms.size >= 250) {
        reject(ws, 'busy')
        return
      }
      let code: string
      do {
        code = String(randomInt(1_000_000)).padStart(6, '0')
      } while (rooms.has(code))
      member = newMember(HOST, packet.profile)
      room = {
        code,
        host: member,
        members: new Map([[HOST, member]]),
        nextId: 1,
        locked: false,
        expires: null,
      }
      rooms.set(code, room)
    } else {
      const found = rooms.get(packet.code)
      if (!found || (found.expires !== null && found.expires <= Date.now())) {
        if (found) close(found)
        reject(ws, packet.token ? 'expired' : 'notFound')
        return
      }
      room = found
      if (packet.token) {
        const previous = Array.from(room.members.values()).find((p) => p.token === packet.token)
        if (!previous) {
          reject(ws, 'expired')
          return
        }
        member = previous
        if (member.socket) reject(member.socket, 'duplicate')
      } else {
        if (!room.host.socket || room.locked) {
          reject(ws, 'started')
          return
        }
        if (room.members.size >= MAX_SEATS) {
          reject(ws, 'full')
          return
        }
        // Never reuse a routing address within a room, even after a kick.
        // Only the independent random ticket can reclaim a seat.
        member = newMember(String(room.nextId++), packet.profile)
        room.members.set(member.info.id, member)
      }
    }

    member.socket = ws
    const isHost = member === room.host
    if (isHost) room.expires = null
    const peers = (
      isHost ? [...room.members.values()].filter((m) => m !== member) : [room.host]
    ).filter((m) => m.socket)
    send(ws, {
      op: 'welcome',
      ticket: { code: room.code, id: member.info.id, token: member.token },
      stun,
      peers: peers.map((m) => m.info),
      hostRemaining: room.expires === null ? null : room.expires - Date.now(),
    })
    for (const peer of peers) send(peer.socket, { op: 'joined', peer: member.info })
    return { room, member }
  }

  wss.on('connection', (ws) => {
    let connection: ReturnType<typeof open>
    let left = false
    // A single host move can require five distinct private state messages.
    // Give each established outbound link its own budget. Unknown targets
    // share the sender budget and cannot create extra counters.
    const budgets = new WeakMap<Member | WebSocket, { left: number; at: number }>()
    function hasCapacity(to?: string) {
      const peer =
        connection && connection.member === connection.room.host && to
          ? connection.room.members.get(to)
          : undefined
      const key = peer ?? ws
      const now = Date.now()
      const budget = budgets.get(key) ?? { left: 100, at: now }
      budget.left = Math.min(100, budget.left + (now - budget.at) * 0.02) - 1
      budget.at = now
      budgets.set(key, budget)
      return budget.left >= 0
    }
    const timeout = setTimeout(() => {
      if (!connection) ws.terminate()
    }, 10_000)
    ws.on('error', () => ws.terminate())
    ws.on('pong', () => awaitingPong.delete(ws))
    ws.on('message', (bytes, binary) => {
      if (ws.readyState !== WebSocket.OPEN) return
      if (binary) {
        if (!connection || !Buffer.isBuffer(bytes)) return reject(ws, 'invalid')
        const { room, member } = connection
        if (ws !== member.socket || !room.members.has(member.info.id)) return
        // Only the host's end carries a four-byte guest address. Guests
        // cannot choose a recipient or supply another sender's address.
        const host = member === room.host
        const size = bytes.length - (host ? 4 : 0)
        if (size <= 0 || size > 24576) return reject(ws, 'invalid')
        const to = host ? String(bytes.readUInt32BE()) : HOST
        if (!hasCapacity(to)) return reject(ws, 'busy')
        if (host) send(room.members.get(to)?.socket, bytes.subarray(4))
        else {
          const frame = Buffer.allocUnsafe(size + 4)
          frame.writeUInt32BE(Number(member.info.id))
          bytes.copy(frame, 4)
          send(room.host.socket, frame)
        }
        return
      }
      let value: unknown
      try {
        value = JSON.parse(bytes.toString())
      } catch {
        reject(ws, 'invalid')
        return
      }
      const parsed = incoming.safeParse(value)
      if (!parsed.success) {
        reject(ws, 'invalid')
        return
      }
      const packet = parsed.data
      if (!hasCapacity(packet.op === 'send' ? packet.to : undefined)) {
        reject(ws, 'busy')
        return
      }
      if (!connection) {
        if (packet.op !== 'open') {
          reject(ws, 'invalid')
          return
        }
        connection = open(ws, packet)
        return
      }
      const { room, member } = connection
      if (ws !== member.socket || !room.members.has(member.info.id)) return
      if (packet.op === 'leave') {
        left = true
        ws.close(1000)
        return
      }
      if (packet.op === 'send') {
        const target = room.members.get(packet.to)
        // No guest-to-guest signaling or cross-room routing.
        if (!target || target === member || (member !== room.host && target !== room.host)) return
        send(target.socket, {
          op: 'receive',
          from: member.info.id,
          route: packet.route,
          data: packet.data,
        })
        return
      }
      if (member !== room.host) return
      if (packet.op === 'lock') room.locked = packet.locked
      if (packet.op === 'remove' && packet.id !== HOST) {
        const target = room.members.get(packet.id)
        room.members.delete(packet.id)
        reject(target?.socket, packet.reason)
      }
    })
    ws.on('close', () => {
      clearTimeout(timeout)
      awaitingPong.delete(ws)
      if (!connection) return
      const { room, member } = connection
      if (member.socket !== ws || !room.members.has(member.info.id)) return
      member.socket = undefined
      if (member === room.host) {
        if (left) {
          close(room)
          return
        }
        room.expires = Date.now() + hostWait
        for (const m of room.members.values())
          send(m.socket, { op: 'left', id: HOST, permanent: false })
      } else {
        if (left) room.members.delete(member.info.id)
        send(room.host.socket, { op: 'left', id: member.info.id, permanent: left })
      }
    })
  })

  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (awaitingPong.has(client)) client.terminate()
      else if (client.readyState === WebSocket.OPEN) {
        awaitingPong.add(client)
        client.ping()
      }
    }
  }, 15000)
  const cleanup = setInterval(
    () => {
      const now = Date.now()
      for (const room of rooms.values())
        if (room.expires !== null && room.expires <= now) close(room)
      for (const [ip, limit] of attempts) if (limit.until <= now) attempts.delete(ip)
    },
    Math.min(hostWait, 1000),
  )

  const dispose = () => {
    clearInterval(heartbeat)
    clearInterval(cleanup)
    for (const client of wss.clients) client.terminate()
    wss.close()
  }
  server.once('close', dispose)
  return wss
}
