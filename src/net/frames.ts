import { HOST, MAX_SEATS } from './constants.ts'

// These tags are reserved for WebSocket control traffic. Game messages
// use the same bytes over WebRTC and through the room service.
export const SIGNAL = 255
export const FALLBACK = 254
export const MAX_FRAME = 24576

// Only the host's socket needs a guest address. IDs are monotonic within
// a room. After many joins an extended address still identifies a unique seat.
const EXTENDED = 255
const GROUP = 0

export function addressed(id: string, data: Uint8Array) {
  const n = Number(id)
  if (!Number.isInteger(n) || n < 1 || n > 0xffffffff) throw new RangeError('Invalid address')
  const prefix = n < EXTENDED ? 1 : 5
  const frame = new Uint8Array(prefix + data.length)
  frame[0] = Math.min(n, EXTENDED)
  if (prefix === 5) new DataView(frame.buffer).setUint32(1, n)
  frame.set(data, prefix)
  return frame
}

export function unpack(frame: Uint8Array, host: boolean) {
  const prefix = host ? (frame[0] === EXTENDED ? 5 : 1) : 0
  if (frame.length <= prefix || frame.length > prefix + MAX_FRAME) return null
  if (!host) return { id: HOST, data: frame }
  const n = prefix === 1 ? frame[0] : new DataView(frame.buffer, frame.byteOffset).getUint32(1)
  if (!n || (prefix === 5 && n < EXTENDED)) return null
  return { id: String(n), data: frame.subarray(prefix) }
}

// Host to server only. An explicit bitmap covers guest IDs 1–8. Later
// arrivals keep their unique addresses and get individual frames.
export function groupFrames(packets: { id: string; data: Uint8Array }[]) {
  const groups: { id: string; mask: number; data: Uint8Array }[] = []
  for (const { id, data } of packets) {
    const n = Number(id)
    const bit = Number.isInteger(n) && n >= 1 && n <= 8 ? 1 << (n - 1) : 0
    // Compare the entire encoded private message, including any receipt.
    const same =
      bit &&
      groups.find(
        (g) => g.mask && g.data.length === data.length && data.every((v, i) => v === g.data[i]),
      )
    if (same) same.mask |= bit
    else groups.push({ id, mask: bit, data })
  }
  return groups.map(({ id, mask, data }) => {
    if (!(mask & (mask - 1))) return addressed(id, data) // zero or one bit
    const frame = new Uint8Array(2 + data.length)
    frame.set([GROUP, mask])
    frame.set(data, 2)
    return frame
  })
}

export function unpackTargets(frame: Uint8Array) {
  if (frame[0] !== GROUP) {
    const single = unpack(frame, true)
    return single && { ids: [single.id], data: single.data }
  }
  if (frame.length <= 2 || frame.length > MAX_FRAME + 2) return null
  const ids = []
  for (let i = 0; i < 8; i++) if (frame[1] & (1 << i)) ids.push(String(i + 1))
  if (ids.length < 2 || ids.length >= MAX_SEATS) return null
  return { ids, data: frame.subarray(2) }
}
