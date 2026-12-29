import type { Page } from '@playwright/test'
import { FALLBACK, SIGNAL, unpack, unpackTargets } from '../../src/net/frames'

interface DirectTraffic {
  bytes: number
  frames: number
  transport: number
}

declare global {
  interface Window {
    directTraffic?: () => Promise<DirectTraffic>
  }
}

// Install before navigation. Keep counters, never store the contents of a
// private message or an ICE candidate. Each direct send is counted only once.
function watchDirect() {
  const Native = window.RTCPeerConnection
  if (!Native || !window.RTCDataChannel) return
  const connections: RTCPeerConnection[] = []
  window.RTCPeerConnection = class extends Native {
    constructor(config?: RTCConfiguration) {
      super(config)
      connections.push(this)
    }
  }
  let bytes = 0,
    frames = 0
  const send = RTCDataChannel.prototype.send
  const encoder = new TextEncoder()
  RTCDataChannel.prototype.send = function (this: RTCDataChannel, data: string | ArrayBuffer) {
    const size = typeof data === 'string' ? encoder.encode(data).length : data.byteLength
    Reflect.apply(send, this, [data])
    bytes += size
    frames++
  } as typeof send
  window.directTraffic = async () => {
    let transport = 0
    for (const connection of connections) {
      const stats = await connection.getStats()
      stats.forEach((s) => {
        if (s.type === 'transport') transport += s.bytesSent ?? 0
      })
    }
    return { bytes, frames, transport }
  }
}

export async function usage(pages: Page[]) {
  // Count both sides of the relay, including the host's address prefix.
  const totals = { control: 0, relay: 0, relayFrames: 0, wsFramed: 0 }
  const record =
    (host: boolean, outbound: boolean) =>
    ({ payload }: { payload: string | Buffer }) => {
      const length = Buffer.byteLength(payload)
      // No permessage-deflate. Client frames add a mask, longer frames
      // include an extended length. Excludes HTTP, ping/pong, TCP and TLS.
      totals.wsFramed +=
        length + 2 + (outbound ? 4 : 0) + (length < 126 ? 0 : length < 65536 ? 2 : 8)
      if (Buffer.isBuffer(payload)) {
        const frame = host ? unpackTargets(payload) : unpack(payload, false)
        if (!frame) throw new Error('Malformed WebSocket frame')
        const tag = frame.data[0]
        if (tag !== SIGNAL && tag !== FALLBACK) {
          totals.relay += length
          totals.relayFrames++
          return
        }
      } else {
        const { op, reason } = JSON.parse(payload)
        if (op === 'error') console.error('Room error:', reason)
      }
      totals.control += length
    }
  for (const p of pages)
    p.on('websocket', (ws) => {
      if (!ws.url().endsWith('/socket')) return
      ws.on('framesent', record(p === pages[0], true))
      ws.on('framereceived', record(p === pages[0], false))
    })
  await Promise.all(pages.map((page) => page.addInitScript(watchDirect)))
  return async () => {
    const sent = await Promise.all(
      pages.map((p) =>
        p.evaluate(async () => window.directTraffic?.() ?? { bytes: 0, frames: 0, transport: 0 }),
      ),
    )
    return {
      ...totals,
      direct: sent.reduce((sum, n) => sum + n.bytes, 0),
      directFrames: sent.reduce((sum, n) => sum + n.frames, 0),
      rtcTransport: sent.reduce((sum, n) => sum + n.transport, 0),
    }
  }
}
