import { describe, expect, it } from 'vitest'
import { addressed, MAX_FRAME, SIGNAL, unpack } from '../src/net/frames'
import { decodeSignal, encodeSignal } from '../src/net/signals'
import type { Signal } from '../src/net/signals'

describe('WebSocket forwarding', () => {
  it('uses a compact address without truncating later guests or nonzero buffer offsets', () => {
    const data = Uint8Array.of(SIGNAL, 3, 0)
    for (const id of ['1', '254', '255', '256', '65536', '4294967295']) {
      const frame = addressed(id, data)
      expect(frame.length - data.length).toBe(Number(id) < 255 ? 1 : 5)
      const slice = Uint8Array.from([1, 2, ...frame, 3]).subarray(2, -1)
      expect(unpack(slice, true)).toEqual({ id, data })
      expect(unpack(slice, false)).toEqual({ id: 'host', data: frame })
    }
  })

  it('rejects missing data, invalid addresses and oversized frames', () => {
    for (const bytes of [[], [0, 1], [1], [255, 1, 2], [255, 0, 0, 0, 1, 2]])
      expect(unpack(Uint8Array.from(bytes), true)).toBeNull()
    for (const id of ['0', 'host', '1.5', '4294967296'])
      expect(() => addressed(id, Uint8Array.of(1))).toThrow()
    expect(unpack(addressed('1', new Uint8Array(MAX_FRAME)), true)?.data).toHaveLength(MAX_FRAME)
    expect(unpack(addressed('1', new Uint8Array(MAX_FRAME + 1)), true)).toBeNull()
    expect(unpack(new Uint8Array(MAX_FRAME + 1), false)).toBeNull()
  })
})

describe('WebRTC signaling', () => {
  it('preserves literal SDP, escapes, optional ICE metadata and unknown extensions', () => {
    const signals: Signal[] = [
      {
        description: {
          type: 'offer',
          sdp: 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\na=group:BUNDLE 0\r\n',
        },
      },
      {
        description: {
          type: 'answer',
          sdp: 'v=0\r\na=setup:active\r\na=unknown:č "x" \\ β \u0000\u001b',
        },
      },
      {
        ice: {
          candidate: 'candidate:12 1 udp 200 room.local 456 typ host generation 0 ufrag abc',
          sdpMid: '0',
          sdpMLineIndex: 0,
          usernameFragment: 'abc',
        },
      },
      {
        ice: {
          candidate: 'candidate:123 1 tcp 1 2001:db8::1 9 typ host tcptype active',
          sdpMid: null,
          sdpMLineIndex: 1,
        },
      },
      { ice: { candidate: '' } },
    ]
    for (const signal of signals) {
      const frame = encodeSignal(signal)
      expect(decodeSignal(frame)).toStrictEqual(signal)
      expect(frame.length).toBeLessThan(Buffer.byteLength(JSON.stringify(signal)))
    }
  })

  it('limits expanded data and rejects invalid tokens', () => {
    expect(() => decodeSignal(Uint8Array.of(SIGNAL, 31))).toThrow('Invalid signal token')
    const frame = new Uint8Array(1000)
    frame[0] = SIGNAL
    expect(() => decodeSignal(frame)).toThrow('Invalid signal token')
  })
})
