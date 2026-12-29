import { describe, expect, it } from 'vitest'
import { addressed, groupFrames, MAX_FRAME, SIGNAL, unpack, unpackTargets } from '../src/net/frames'
import { decodeSignal, encodeSignal } from '../src/net/signals'
import type { Signal } from '../src/net/signals'

describe('WebSocket forwarding', () => {
  it('only shares identical messages and preserves every address across guest turnover', () => {
    const data = Uint8Array.of(17, 8, 1)
    const different = Uint8Array.of(17, 8, 2)
    const shorter = data.slice(0, -1)
    const originals = [
      { id: '1', data },
      { id: '3', data: different },
      { id: '5', data: shorter },
      { id: '8', data: data.slice() },
      { id: '9', data },
    ]
    const frames = groupFrames(originals)
    expect(frames).toHaveLength(4)
    expect(unpackTargets(frames[0])).toEqual({ ids: ['1', '8'], data })
    for (const { id, data } of originals) {
      const received = frames.map(unpackTargets).filter((f) => f?.ids.includes(id))
      expect(received.map((f) => f!.data)).toEqual([data])
    }
    // Enumerate all permitted masks, including mixed direct and relay tables.
    for (let mask = 0; mask <= 255; mask++) {
      const ids = Array.from({ length: 8 }, (_, i) => String(i + 1)).filter(
        (_, i) => mask & (1 << i),
      )
      const frame = Uint8Array.of(0, mask, ...data)
      if (ids.length < 2 || ids.length > 5) expect(unpackTargets(frame)).toBeNull()
      else {
        expect(groupFrames(ids.map((id) => ({ id, data })))).toEqual([frame])
        expect(unpackTargets(frame)).toEqual({ ids, data })
      }
    }
    expect(unpackTargets(Uint8Array.of(0, 3))).toBeNull()
    const large = new Uint8Array(MAX_FRAME + 3)
    large[1] = 3
    expect(unpackTargets(large)).toBeNull()
  })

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
