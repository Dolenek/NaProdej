import { HOST } from './constants.ts'

// These tags are reserved for WebSocket control traffic. Game messages
// use the same bytes over WebRTC and through the room service.
export const SIGNAL = 255
export const FALLBACK = 254
export const MAX_FRAME = 24576

// Only the host's socket needs a guest address. IDs are monotonic within
// a room. After many joins an extended address still identifies a unique seat.
const EXTENDED = 255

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
