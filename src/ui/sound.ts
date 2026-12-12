import { preference, remember } from '../net/save'

let context: AudioContext | undefined
let enabled = preference('sound', 'on') === 'on'

export function soundOn() {
  return enabled
}
export function toggleSound() {
  enabled = !enabled
  remember('sound', enabled ? 'on' : 'off')
  if (enabled) chime('turn')
  return enabled
}

// Short, original notes synthesized on demand. No audio files, no autoplay.
export function unlockSound() {
  if (!enabled || !window.AudioContext) return
  try {
    context ??= new AudioContext()
    if (context.state === 'suspended') void context.resume().catch(() => {})
  } catch {
    context = undefined
  }
}

const notes = {
  turn: [523, 784],
  card: [440],
  deal: [392, 523, 659],
  finish: [392, 523, 659, 784, 1047],
}
export function chime(kind: keyof typeof notes) {
  const audio = context
  if (!enabled || !audio || audio.state !== 'running') return
  notes[kind].forEach((frequency, i) => {
    const start = audio.currentTime + i * 0.088
    const tone = audio.createOscillator()
    const gain = audio.createGain()
    tone.type = kind === 'card' ? 'triangle' : 'sine'
    tone.frequency.value = frequency
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(0.055, start + 0.009)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22)
    tone.connect(gain).connect(audio.destination)
    tone.start(start)
    tone.stop(start + 0.23)
  })
}
