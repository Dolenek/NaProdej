// Short mono effects. Each is rendered once at the output device's sample rate.
// Durations and gains are deliberately different: a card is quieter than the gavel.
const settings = {
  gavel: [0.34, 0.62],
  slide: [0.18, 0.16],
  land: [0.14, 0.27],
  lock: [0.19, 0.35],
  turn: [0.38, 0.1],
  win: [0.56, 0.15],
  finish: [0.92, 0.18],
}
export type Sound = keyof typeof settings

export function renderSound(kind: Sound, rate: number) {
  const [seconds, peak] = settings[kind]
  const pcm = new Float32Array(Math.ceil(seconds * rate))
  // A local, repeatable noise source independent of the shuffle.
  let seed = 127
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2 ** 31 - 1
  }

  function ring(start: number, hz: number, gain: number, decay: number) {
    const first = Math.round(start * rate)
    const end = Math.min(pcm.length, first + decay * 7 * rate)
    const angular = 2 * Math.PI * hz
    for (let i = first; i < end; i++) {
      const t = (i - first) / rate
      pcm[i] += gain * Math.sin(angular * t) * Math.exp(-t / decay)
    }
  }

  // Filtered paper friction or the sharp first millisecond of a contact.
  function rustle(start: number, gain: number, attack: number, decay: number, cutoff: number) {
    const first = Math.round(start * rate)
    const end = Math.min(pcm.length, first + (attack + decay * 6) * rate)
    let low = 0
    let body = 0
    const a = 1 - Math.exp((-2 * Math.PI * cutoff) / rate)
    const b = 1 - Math.exp((-2 * Math.PI * 750) / rate)
    for (let i = first; i < end; i++) {
      const t = (i - first) / rate
      const envelope = t < attack ? t / attack : Math.exp((attack - t) / decay)
      low += a * (noise() - low)
      body += b * (low - body)
      pcm[i] += (low - body) * gain * envelope
    }
  }

  if (kind === 'gavel') {
    // Inharmonic wood modes. The block reverberates longer than the head.
    const strike = (start: number, force: number) => {
      rustle(start, 1.65 * force, 0.0003, 0.0038, 8200)
      rustle(start, 0.88 * force, 0.001, 0.012, 2800)
      ring(start, 184, 0.46 * force, 0.024)
      ring(start, 336, 0.66 * force, 0.035)
      ring(start, 562, 0.85 * force, 0.021)
      ring(start, 916, 0.64 * force, 0.011)
      ring(start, 1473, 0.33 * force, 0.008)
      ring(start, 2837, 0.26 * force, 0.005)
    }
    strike(0, 1)
    strike(0.082, 0.23)
    // Early reflections soften the abrupt stop without a long reverb tail.
    for (const delay of [0.014, 0.029, 0.047]) {
      const samples = Math.round(delay * rate)
      for (let i = pcm.length - 1; i >= samples; i--) pcm[i] += pcm[i - samples] * 0.11
    }
  } else if (kind === 'slide') {
    rustle(0, 0.8, 0.025, 0.034, 2900)
    rustle(0.022, 0.68, 0.042, 0.022, 5600)
    rustle(0.081, 0.32, 0.008, 0.019, 3500)
  } else if (kind === 'land' || kind === 'lock') {
    rustle(0, 1, 0.0006, 0.008, 6300)
    rustle(0.012, 0.65, 0.002, 0.012, 3100)
    ring(0, 233, 0.48, 0.014)
    ring(0, 735, 0.28, 0.008)
    if (kind === 'lock') {
      rustle(0.055, 0.7, 0.0003, 0.006, 7200)
      ring(0.055, 1170, 0.48, 0.013)
      ring(0.055, 1580, 0.19, 0.008)
    }
  } else {
    const notes = {
      turn: [523, 659],
      win: [392, 523, 784],
      finish: [392, 523, 659, 784, 1047],
    }
    notes[kind].forEach((hz, index) => {
      const start = index * (kind === 'finish' ? 0.108 : 0.08)
      ring(start, hz, 1, kind === 'turn' ? 0.04 : 0.07)
      ring(start, hz * 2, 0.22, 0.028)
      ring(start, hz * 3.98, 0.17, 0.012)
    })
  }
  let max = 0
  for (const sample of pcm) max = Math.max(max, Math.abs(sample))
  for (let i = 0; i < pcm.length; i++) {
    pcm[i] *= (peak / max) * Math.min(1, (pcm.length - 1 - i) / (rate * 0.009))
  }
  return pcm
}
