import { once } from 'node:events'
import { createServer } from 'node:http'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { WebSocket } from 'ws'
import { attachRooms } from '../server/rooms'
import { addressed, groupFrames, SIGNAL, unpack } from '../src/net/frames'
import { VERSION } from '../src/net/protocol'
import type { Notification } from '../src/net/protocol'
import { incoming, type Packet } from '../src/net/packets'

let origin: string
let http: ReturnType<typeof createServer>
const sockets = new Set<WebSocket>()
beforeEach(async () => {
  http = createServer()
  attachRooms(http, { hostWait: 450, stun: [] })
  http.listen(0, '127.0.0.1')
  await once(http, 'listening')
  const addr = http.address()
  if (!addr || typeof addr === 'string') throw new Error('test server')
  origin = 'http://127.0.0.1:' + addr.port
})
afterEach(async () => {
  for (const ws of sockets) ws.terminate()
  sockets.clear()
  http.close()
  await once(http, 'close')
})

async function client(code?: string, token?: string) {
  const ws = new WebSocket(origin.replace('http', 'ws') + '/socket', { origin })
  sockets.add(ws)
  const inbox: Notification[] = []
  const frames: Buffer[] = []
  ws.on('message', (buf, binary) => {
    if (binary) frames.push(buf as Buffer)
    else inbox.push(JSON.parse(buf.toString()))
  })
  function relay(id: string, value: string) {
    ws.send(addressed(id, Buffer.from(value)))
  }
  async function frame() {
    if (!frames.length) await once(ws, 'message')
    return frames.shift()!
  }
  const send = (packet: Packet) => ws.send(JSON.stringify(packet))
  await once(ws, 'open')
  send({ op: 'open', version: VERSION, profile: { name: 'Alice', avatar: 1 }, code, token })
  async function next<K extends Notification['op']>(op: K) {
    if (inbox.length === 0) await once(ws, 'message')
    const n = inbox.shift()
    if (n?.op !== op) throw new Error('Expected ' + op + ', got ' + JSON.stringify(n))
    return n as Extract<Notification, { op: K }>
  }
  return { ws, next, send, inbox, relay, frame, frames }
}

describe('room service', () => {
  it('trims names before checking the shared nickname and avatar limits', () => {
    const parse = (name: unknown, avatar: unknown) =>
      incoming.safeParse({ op: 'open', version: VERSION, profile: { name, avatar } })
    expect(parse('  Jiří 🏡  ', 5)).toMatchObject({
      success: true,
      data: { profile: { name: 'Jiří 🏡', avatar: 5 } },
    })
    for (const name of ['', '   ', null, 2, 'a\u200bb', 'a\nb', 'X'.repeat(19)])
      expect(parse(name, 0).success).toBe(false)
    for (const avatar of [-1, 0.1, 6, '0', null]) expect(parse('Eva', avatar).success).toBe(false)
  })

  it('delivers shared frames only to the selected guests and never lets a guest multicast', async () => {
    const host = await client()
    const { ticket } = await host.next('welcome')
    const guests = []
    for (let i = 0; i < 3; i++) {
      const peer = await client(ticket.code)
      const { ticket: seat } = await peer.next('welcome')
      await host.next('joined')
      guests.push({ peer, id: seat.id })
    }
    const common = Buffer.from('public')
    const [frame] = groupFrames([guests[0], guests[2]].map(({ id }) => ({ id, data: common })))
    guests[1].peer.ws.send(frame)
    expect(unpack(await host.frame(), true)).toEqual({ id: guests[1].id, data: Buffer.from(frame) })
    host.ws.send(frame)
    for (const { id } of guests) host.relay(id, 'private-' + id)
    for (const [index, { peer, id }] of guests.entries()) {
      if (index !== 1) expect(await peer.frame()).toEqual(common)
      expect((await peer.frame()).toString()).toBe('private-' + id)
    }
    host.ws.send(Buffer.of(0, 255, 12))
    expect((await host.next('error')).reason).toBe('invalid')
  })

  it('rejects invalid binary lengths and never recycles a removed address', async () => {
    const host = await client()
    const { ticket } = await host.next('welcome')
    const first = await client(ticket.code)
    const { ticket: old } = await first.next('welcome')
    await host.next('joined')
    host.send({ op: 'remove', id: old.id, reason: 'removed' })
    await first.next('error')
    const next = await client(ticket.code)
    const { ticket: fresh } = await next.next('welcome')
    await host.next('joined')
    expect(fresh.id).not.toBe(old.id)
    host.relay(old.id, 'stale')
    host.relay(fresh.id, 'new')
    expect((await next.frame()).toString()).toBe('new')
    next.ws.send(Buffer.alloc(24577))
    expect((await next.next('error')).reason).toBe('invalid')
    await host.next('left')
    host.ws.send(Buffer.of(1))
    expect((await host.next('error')).reason).toBe('invalid')
  })

  it('authenticates a restored seat, routes only through host and locks a table', async () => {
    const host = await client()
    const {
      ticket: { code, token },
    } = await host.next('welcome')
    expect(code).toMatch(/^\d{6}$/)
    const a = await client(code)
    const aw = await a.next('welcome')
    const aJoin = await host.next('joined')
    expect(aJoin.peer.id).toBe(aw.ticket.id)
    expect(JSON.stringify(aw)).not.toContain(token)
    const b = await client(code)
    const bw = await b.next('welcome')
    await host.next('joined')
    a.relay(bw.ticket.id, 'guest cannot address another guest')
    const incoming = unpack(await host.frame(), true)!
    expect(incoming.id).toBe(aw.ticket.id)
    expect(unpack(incoming.data, true)?.id).toBe(bw.ticket.id)
    expect(b.frames).toEqual([])
    const signal = Buffer.of(SIGNAL, 42)
    a.ws.send(signal)
    const message = unpack(await host.frame(), true)!
    expect(message).toEqual({ id: aw.ticket.id, data: signal })
    expect(b.inbox).toEqual([])
    host.send({ op: 'lock', locked: true })
    host.relay(aw.ticket.id, 'fallback data')
    expect((await a.frame()).toString()).toEqual('fallback data')
    const outsider = await client(code)
    expect((await outsider.next('error')).reason).toBe('started')
    const fake = await client(code, 'f'.repeat(48))
    expect((await fake.next('error')).reason).toBe('expired')
    a.ws.terminate()
    expect((await host.next('left')).permanent).toBe(false)
    const resuming = await client(code, aw.ticket.token)
    expect((await resuming.next('welcome')).ticket).toEqual(aw.ticket)
    await host.next('joined')
    host.send({ op: 'remove', id: aw.ticket.id, reason: 'removed' })
    expect((await resuming.next('error')).reason).toBe('removed')
    const evicted = await client(code, aw.ticket.token)
    expect((await evicted.next('error')).reason).toBe('expired')
  })

  it('lets the same host resume and notifies guests on an explicit exit', async () => {
    const original = await client()
    const { ticket } = await original.next('welcome')
    const guest = await client(ticket.code)
    await guest.next('welcome')
    await original.next('joined')
    original.ws.terminate()
    expect((await guest.next('left')).id).toBe('host')
    const returned = await client(ticket.code, ticket.token)
    expect((await returned.next('welcome')).peers.length).toBe(1)
    expect((await guest.next('joined')).peer.id).toBe('host')
    returned.send({ op: 'leave' })
    expect((await guest.next('error')).reason).toBe('closed')
    const late = await client(ticket.code)
    expect((await late.next('error')).reason).toBe('notFound')
  })

  it('moves an occupied seat to a new tab without disconnecting the replacement', async () => {
    const host = await client()
    const { ticket } = await host.next('welcome')
    const oldGuest = await client(ticket.code)
    const { ticket: seat } = await oldGuest.next('welcome')
    await host.next('joined')

    const guestClosed = once(oldGuest.ws, 'close')
    const guest = await client(ticket.code, seat.token)
    expect((await guest.next('welcome')).ticket).toEqual(seat)
    expect((await oldGuest.next('error')).reason).toBe('duplicate')
    await guestClosed
    expect((await host.next('joined')).peer.id).toBe(seat.id)
    guest.ws.send(Buffer.from('still here'))
    expect(unpack(await host.frame(), true)?.id).toBe(seat.id)

    const hostClosed = once(host.ws, 'close')
    const newHost = await client(ticket.code, ticket.token)
    const welcome = await newHost.next('welcome')
    expect(welcome.ticket).toEqual(ticket)
    expect(welcome.peers.map((p) => p.id)).toEqual([seat.id])
    expect((await host.next('error')).reason).toBe('duplicate')
    await hostClosed
    expect((await guest.next('joined')).peer.id).toBe('host')
    newHost.relay(seat.id, 'same room')
    expect((await guest.frame()).toString()).toBe('same room')
    const newcomer = await client(ticket.code)
    expect((await newcomer.next('welcome')).hostRemaining).toBeNull()
  })

  it('lets a host send a burst of simultaneous turns to all five guests', async () => {
    const host = await client()
    const { ticket } = await host.next('welcome')
    const guests = []
    for (let i = 1; i < 6; i++) {
      const peer = await client(ticket.code)
      const { ticket: seat } = await peer.next('welcome')
      await host.next('joined')
      guests.push({ peer, id: seat.id })
    }
    // Five copies of each state, plus individual acknowledgements.
    for (let i = 0; i < 36; i++) {
      for (const { id } of guests) host.relay(id, String(i))
    }
    await Promise.all(
      guests.map(async ({ peer }) => {
        for (let i = 0; i < 36; i++) expect((await peer.frame()).toString()).toBe(String(i))
      }),
    )
    expect(host.inbox).toEqual([])
  })

  it('expires abandoned rooms', async () => {
    const host = await client()
    const { ticket } = await host.next('welcome')
    const guest = await client(ticket.code)
    await guest.next('welcome')
    host.ws.terminate()
    await guest.next('left')
    expect((await guest.next('error')).reason).toBe('closed')
    const late = await client(ticket.code, ticket.token)
    expect((await late.next('error')).reason).toBe('expired')
  })

  it('rejects a seventh participant and malformed messages', async () => {
    const host = await client()
    const { ticket } = await host.next('welcome')
    for (let i = 0; i < 5; i++) {
      const guest = await client(ticket.code)
      await guest.next('welcome')
    }
    const seventh = await client(ticket.code)
    expect((await seventh.next('error')).reason).toBe('full')
    const other = await client()
    await other.next('welcome')
    other.ws.send('{')
    expect((await other.next('error')).reason).toBe('invalid')
  })
})
