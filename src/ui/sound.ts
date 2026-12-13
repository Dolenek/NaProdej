import { preference, remember } from '../net/save'
import { renderSound } from './samples'
import type { Sound } from './samples'

let enabled = preference('sound', 'on') === 'on'
let context: AudioContext | undefined
const buffers = new Map<Sound, AudioBuffer>()
const playing = new Set<AudioBufferSourceNode>()

export function soundOn() {
  return enabled
}

// Called by a user gesture. The rest of the table works without an audio device.
export function unlockSound() {
  if (!enabled || !window.AudioContext) return
  try {
    context ??= new AudioContext({ latencyHint: 'interactive' })
    if (context.state !== 'running') return context.resume().catch(() => {})
  } catch {
    context = undefined
  }
}

export function silence() {
  // Stop scheduled impacts too, so unmuting can't replay an old bid.
  for (const source of playing) source.stop()
  playing.clear()
}

export function toggleSound() {
  enabled = !enabled
  remember('sound', enabled ? 'on' : 'off')
  if (enabled) void Promise.resolve(unlockSound()).then(() => playSound('turn'))
  else silence()
  return enabled
}

export function playSound(kind: Sound, delayMs = 0, volume = 1) {
  const audio = context
  if (!enabled || !audio || audio.state !== 'running' || document.hidden) return
  let buffer = buffers.get(kind)
  if (!buffer) {
    const samples = renderSound(kind, audio.sampleRate)
    buffer = audio.createBuffer(1, samples.length, audio.sampleRate)
    buffer.copyToChannel(samples, 0)
    buffers.set(kind, buffer)
  }
  const source = audio.createBufferSource()
  source.buffer = buffer
  const gain = audio.createGain()
  gain.gain.value = volume
  source.connect(gain).connect(audio.destination)
  source.onended = () => playing.delete(source)
  playing.add(source)
  source.start(audio.currentTime + delayMs / 1000)
}
