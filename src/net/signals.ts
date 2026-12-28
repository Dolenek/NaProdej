import { MAX_FRAME, SIGNAL } from './frames'

export type Signal = { description: RTCSessionDescriptionInit } | { ice: RTCIceCandidateInit }

// JSON.stringify escapes all U+0000..001F characters. Use those unused
// bytes for common literal fragments. Browser-specific SDP extensions,
// ICE candidates and unknown fields pass through verbatim. Token order
// is part of the wire protocol. No parsing or rewriting of SDP values.
const fragments = [
  '{"description":{"type":"offer","sdp":"',
  '{"description":{"type":"answer","sdp":"',
  'v=0\\r\\no=- ',
  ' IN IP4 127.0.0.1\\r\\ns=-\\r\\nt=0 0\\r\\n',
  'a=group:BUNDLE 0\\r\\n',
  'a=extmap-allow-mixed\\r\\n',
  'a=msid-semantic: WMS\\r\\n',
  'm=application 9 UDP/DTLS/SCTP webrtc-datachannel\\r\\n',
  'c=IN IP4 0.0.0.0\\r\\n',
  'a=ice-ufrag:',
  '\\r\\na=ice-pwd:',
  '\\r\\na=ice-options:trickle',
  '\\r\\na=fingerprint:sha-256 ',
  '\\r\\na=setup:actpass',
  '\\r\\na=setup:active',
  '\\r\\na=mid:0\\r\\na=sctp-port:5000\\r\\na=max-message-size:262144\\r\\n',
  '{"ice":{"candidate":"candidate:',
  ' 1 udp ',
  ' 1 tcp ',
  '.local ',
  ' typ host generation 0 ufrag ',
  ' typ host tcptype passive generation 0 ufrag ',
  ' typ srflx raddr ',
  ' generation 0 ufrag ',
  ' network-id ',
  ' network-cost ',
  '","sdpMid":"0","sdpMLineIndex":0,"usernameFragment":"',
  '"}}',
]
const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true })

export function encodeSignal(signal: Signal) {
  let payload = JSON.stringify(signal)
  for (const [i, fragment] of fragments.entries())
    payload = payload.replaceAll(fragment, String.fromCharCode(i))
  const bytes = encoder.encode(payload)
  const frame = new Uint8Array(1 + bytes.length)
  frame[0] = SIGNAL
  frame.set(bytes, 1)
  return frame
}

export function decodeSignal(frame: Uint8Array): Signal {
  if (frame[0] !== SIGNAL || frame.length > MAX_FRAME) throw new RangeError('Invalid signal')
  let length = frame.length - 1
  const payload = decoder.decode(frame.subarray(1)).replace(/[\x00-\x1f]/g, (token) => {
    const fragment = fragments[token.charCodeAt(0)]
    if (!fragment || (length += fragment.length - 1) > MAX_FRAME)
      throw new RangeError('Invalid signal token')
    return fragment
  })
  return JSON.parse(payload)
}
