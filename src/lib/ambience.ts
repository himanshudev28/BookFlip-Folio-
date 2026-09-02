import type { AmbienceId } from '@/types'
import { sharedAudioContext } from './sound'

/**
 * Room tone (spec §23).
 *
 * Four rooms and a silence, all synthesised. Nothing here is a recording, and
 * that is a decision rather than a compromise: this app's defining promise is
 * that it works with the connection off, and a feature that streams would be
 * the one part of the reader that stops when the Wi-Fi does. Bundling loops
 * instead would put several megabytes of audio into every reader's precache to
 * serve the few who ever turn it on.
 *
 * The brief was explicit that this must not feel like a music player, so there
 * is no transport, no track, nothing to skip, and no visualiser. You pick a
 * room and it is quietly there. The ceiling on the master gain is deliberately
 * low — this is meant to sit under reading, not to be listened to.
 */

/** Nothing here is ever allowed above this, whatever the volume slider says. */
const CEILING = 0.22

/** How long a room takes to arrive or leave. Long enough not to be an event. */
const FADE = 1.4

/* ---------------------------------------------------------------------------
   Noise
--------------------------------------------------------------------------- */

type NoiseKind = 'white' | 'pink' | 'brown'

const cache = new Map<string, AudioBuffer>()

/**
 * A few seconds of noise, cached per context and colour.
 *
 * Long enough that the loop point is not audible as a rhythm — a one-second
 * buffer looped is a one-second pulse, which the ear finds instantly and then
 * cannot stop hearing.
 */
function noise(ac: AudioContext, kind: NoiseKind, seconds = 6): AudioBuffer {
  const key = `${kind}:${seconds}:${ac.sampleRate}`
  const hit = cache.get(key)
  if (hit) return hit

  const frames = Math.floor(ac.sampleRate * seconds)
  const buffer = ac.createBuffer(1, frames, ac.sampleRate)
  const d = buffer.getChannelData(0)

  if (kind === 'white') {
    for (let i = 0; i < frames; i++) d[i] = Math.random() * 2 - 1
  } else if (kind === 'pink') {
    // Paul Kellett's filter: roughly −3dB per octave.
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0
    for (let i = 0; i < frames; i++) {
      const w = Math.random() * 2 - 1
      b0 = 0.99886 * b0 + w * 0.0555179
      b1 = 0.99332 * b1 + w * 0.0750759
      b2 = 0.969 * b2 + w * 0.153852
      b3 = 0.8665 * b3 + w * 0.3104856
      b4 = 0.55 * b4 + w * 0.5329522
      b5 = -0.7616 * b5 - w * 0.016898
      d[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362
      b6 = w * 0.115926
    }
  } else {
    // Brown: integrated white, leaked so it cannot wander off centre.
    let last = 0
    for (let i = 0; i < frames; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02
      d[i] = last
    }
  }

  // Normalised, then cross-faded at the seam so the loop does not click. A
  // click every six seconds is the single most recognisable tell of a
  // synthesised bed, and it is the reason to do this rather than hope.
  let peak = 0
  for (let i = 0; i < frames; i++) peak = Math.max(peak, Math.abs(d[i]))
  if (peak > 0) {
    const scale = 0.9 / peak
    for (let i = 0; i < frames; i++) d[i] *= scale
  }
  const seam = Math.floor(ac.sampleRate * 0.05)
  for (let i = 0; i < seam; i++) {
    const t = i / seam
    d[i] = d[i] * t + d[frames - seam + i] * (1 - t)
  }

  cache.set(key, buffer)
  return buffer
}

/** A looping noise source through a filter chain, started immediately. */
function bed(
  ac: AudioContext,
  destination: AudioNode,
  kind: NoiseKind,
  filters: BiquadFilterNode[],
  gain: number,
): () => void {
  const src = ac.createBufferSource()
  src.buffer = noise(ac, kind)
  src.loop = true
  // A random entry point, so two rooms opened in the same session do not begin
  // from the same sample and phase against each other identically.
  src.loopStart = 0
  src.loopEnd = src.buffer.duration

  const level = ac.createGain()
  level.gain.value = gain

  let node: AudioNode = src
  for (const filter of filters) node = node.connect(filter)
  node.connect(level).connect(destination)

  src.start(ac.currentTime, Math.random() * src.buffer.duration)
  return () => {
    try {
      src.stop()
    } catch {
      /* already stopped */
    }
    src.disconnect()
    for (const filter of filters) filter.disconnect()
    level.disconnect()
  }
}

function biquad(
  ac: AudioContext,
  type: BiquadFilterType,
  frequency: number,
  q = 0.7,
): BiquadFilterNode {
  const filter = ac.createBiquadFilter()
  filter.type = type
  filter.frequency.value = frequency
  filter.Q.value = q
  return filter
}

/* ---------------------------------------------------------------------------
   Scheduling the irregular things
--------------------------------------------------------------------------- */

/**
 * Grains — raindrops, crackle, the distant sounds of a room — scheduled a
 * little ahead of time.
 *
 * A timer that fires one grain per tick is at the mercy of the event loop, and
 * the ear hears the jitter as a stutter. This looks ahead a second and books
 * everything in that window against the audio clock instead, which is the only
 * clock that is accurate.
 */
function scatter(
  ac: AudioContext,
  meanGap: number,
  play: (at: number) => void,
): () => void {
  const LOOKAHEAD = 1.0
  let next = ac.currentTime + Math.random() * meanGap

  const pump = () => {
    const horizon = ac.currentTime + LOOKAHEAD
    while (next < horizon) {
      play(next)
      // Exponential gaps: real scattered events cluster and leave holes.
      // Evenly spaced grains sound like a machine, which is the whole problem.
      next += Math.max(0.02, -Math.log(1 - Math.random()) * meanGap)
    }
  }

  pump()
  const timer = window.setInterval(pump, 400)
  return () => window.clearInterval(timer)
}

/** One short filtered burst of noise — the unit every grain is built from. */
function grain(
  ac: AudioContext,
  destination: AudioNode,
  at: number,
  {
    kind = 'white',
    type = 'bandpass',
    frequency,
    q = 1,
    attack = 0.002,
    duration,
    gain,
    rate = 1,
  }: {
    kind?: NoiseKind
    type?: BiquadFilterType
    frequency: number
    q?: number
    attack?: number
    duration: number
    gain: number
    rate?: number
  },
): void {
  const src = ac.createBufferSource()
  src.buffer = noise(ac, kind)
  src.playbackRate.value = rate

  const filter = biquad(ac, type, frequency, q)
  const level = ac.createGain()
  level.gain.setValueAtTime(0.0001, at)
  level.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), at + attack)
  level.gain.setTargetAtTime(0.0001, at + attack, duration / 3)

  src.connect(filter).connect(level).connect(destination)
  src.start(at, Math.random() * (src.buffer.duration - duration - 0.1), duration + 0.1)
  src.stop(at + duration + 0.15)
  src.onended = () => {
    src.disconnect()
    filter.disconnect()
    level.disconnect()
  }
}

/* ---------------------------------------------------------------------------
   The rooms
--------------------------------------------------------------------------- */

type Teardown = () => void

function buildRain(ac: AudioContext, out: GainNode): Teardown[] {
  return [
    // The hiss of it, and the body underneath. Two beds rather than one wide
    // one: rain heard through a window is bright on top and dull below, and a
    // single band lands somewhere between the two sounding like static.
    bed(ac, out, 'white', [biquad(ac, 'highpass', 900), biquad(ac, 'lowpass', 7000)], 0.20),
    bed(ac, out, 'pink', [biquad(ac, 'bandpass', 420, 0.6)], 0.30),
    // Individual drops on the glass, sparse enough to be noticed rather than
    // counted.
    scatter(ac, 0.55, (at) =>
      grain(ac, out, at, {
        frequency: 1400 + Math.random() * 2600,
        q: 3.5,
        duration: 0.02 + Math.random() * 0.03,
        gain: 0.05 + Math.random() * 0.09,
      }),
    ),
  ]
}

function buildFire(ac: AudioContext, out: GainNode): Teardown[] {
  /**
   * The draw of the flame: a very slow swell, so the bed breathes instead of
   * sitting flat. Without it a fire is just brown noise.
   *
   * On its own node, deliberately. An oscillator connected to an AudioParam
   * *adds* to whatever is scheduled there, so pointing this at the master gain
   * would have it fighting the fade-in ramp and the volume slider — and, at a
   * depth larger than the master level, driving the gain negative twice a
   * cycle, which inverts the whole room.
   */
  const swell = ac.createGain()
  swell.gain.value = 1
  swell.connect(out)

  const teardowns: Teardown[] = [
    bed(ac, swell, 'brown', [biquad(ac, 'lowpass', 320)], 0.55),
    bed(ac, swell, 'pink', [biquad(ac, 'bandpass', 700, 0.5)], 0.08),
  ]

  const breath = ac.createOscillator()
  const depth = ac.createGain()
  breath.frequency.value = 0.09
  depth.gain.value = 0.22
  breath.connect(depth).connect(swell.gain)
  breath.start()
  teardowns.push(() => {
    breath.stop()
    breath.disconnect()
    depth.disconnect()
    swell.disconnect()
  })

  // Snaps and pops, in bursts — a fire crackles in flurries, not on a metronome.
  teardowns.push(
    scatter(ac, 0.9, (at) => {
      const pops = 1 + Math.floor(Math.random() * 3)
      for (let i = 0; i < pops; i++) {
        grain(ac, out, at + i * (0.02 + Math.random() * 0.05), {
          type: 'highpass',
          frequency: 1800 + Math.random() * 2600,
          duration: 0.008 + Math.random() * 0.014,
          gain: 0.06 + Math.random() * 0.16,
        })
      }
    }),
  )

  return teardowns
}

function buildLibrary(ac: AudioContext, out: GainNode): Teardown[] {
  return [
    // Almost nothing: the sound a large quiet room makes. The point of this
    // room is the absence, and anything more becomes an office.
    bed(ac, out, 'brown', [biquad(ac, 'lowpass', 180)], 0.5),
    bed(ac, out, 'pink', [biquad(ac, 'lowpass', 900), biquad(ac, 'highpass', 200)], 0.035),
    // A page turned somewhere else in the room, every half minute or so.
    scatter(ac, 26, (at) =>
      grain(ac, out, at, {
        kind: 'pink',
        type: 'bandpass',
        frequency: 1600 + Math.random() * 900,
        q: 0.8,
        attack: 0.03,
        duration: 0.22,
        gain: 0.05,
      }),
    ),
    // And a chair, or a floorboard, much less often than that.
    scatter(ac, 55, (at) =>
      grain(ac, out, at, {
        kind: 'brown',
        type: 'bandpass',
        frequency: 220 + Math.random() * 180,
        q: 2,
        attack: 0.08,
        duration: 0.5,
        gain: 0.06,
      }),
    ),
  ]
}

function buildCafe(ac: AudioContext, out: GainNode): Teardown[] {
  return [
    bed(ac, out, 'brown', [biquad(ac, 'lowpass', 500)], 0.4),
    // The murmur: speech-band noise, which is what a room of conversation you
    // cannot make out actually is.
    bed(ac, out, 'pink', [biquad(ac, 'bandpass', 620, 0.45)], 0.22),
    bed(ac, out, 'white', [biquad(ac, 'highpass', 3000), biquad(ac, 'lowpass', 9000)], 0.02),
    // Syllables rising out of the murmur — short, mid-band, never words.
    scatter(ac, 1.4, (at) =>
      grain(ac, out, at, {
        kind: 'pink',
        frequency: 400 + Math.random() * 900,
        q: 1.6,
        attack: 0.04,
        duration: 0.14 + Math.random() * 0.22,
        gain: 0.05 + Math.random() * 0.06,
      }),
    ),
    // Cups and cutlery, rarely.
    scatter(ac, 9, (at) =>
      grain(ac, out, at, {
        type: 'bandpass',
        frequency: 3200 + Math.random() * 3600,
        q: 8,
        duration: 0.05,
        gain: 0.05 + Math.random() * 0.05,
      }),
    ),
  ]
}

const ROOMS: Record<Exclude<AmbienceId, 'none'>, (ac: AudioContext, out: GainNode) => Teardown[]> = {
  rain: buildRain,
  fire: buildFire,
  library: buildLibrary,
  cafe: buildCafe,
}

export const AMBIENCE_LABELS: Record<AmbienceId, string> = {
  none: 'Silence',
  rain: 'Rain',
  fire: 'Fireplace',
  library: 'Library',
  cafe: 'Café',
}

/* ---------------------------------------------------------------------------
   The one playing
--------------------------------------------------------------------------- */

interface Playing {
  id: AmbienceId
  master: GainNode
  teardowns: Teardown[]
}

let playing: Playing | null = null
let wanted: { id: AmbienceId; volume: number } = { id: 'none', volume: 0 }

function fadeOutAndStop(room: Playing, ac: AudioContext): void {
  const now = ac.currentTime
  room.master.gain.cancelScheduledValues(now)
  room.master.gain.setValueAtTime(room.master.gain.value, now)
  room.master.gain.linearRampToValueAtTime(0.0001, now + FADE * 0.5)
  // Torn down after the fade has finished, not with it — stopping the sources
  // at the moment the ramp starts is how a "fade out" becomes a cut.
  window.setTimeout(() => {
    for (const stop of room.teardowns) stop()
    room.master.disconnect()
  }, FADE * 500 + 120)
}

/**
 * Puts a room on, changes which one, or turns it off.
 *
 * Safe to call with the same arguments repeatedly — a re-render must not
 * restart the rain.
 */
export function setAmbience(id: AmbienceId, volume: number): void {
  wanted = { id, volume }

  const ac = sharedAudioContext()
  if (!ac) return

  const level = id === 'none' ? 0 : Math.min(1, Math.max(0, volume)) * CEILING

  // Same room, new volume: ride the gain rather than rebuilding the graph.
  if (playing && playing.id === id && level > 0) {
    const now = ac.currentTime
    playing.master.gain.cancelScheduledValues(now)
    playing.master.gain.setTargetAtTime(level, now, 0.15)
    return
  }

  if (playing) {
    fadeOutAndStop(playing, ac)
    playing = null
  }

  if (id === 'none' || level <= 0) return

  // Started from a control the reader just touched, so the gesture that
  // unlocks audio has already happened. On a reload it has not, and `resume`
  // is a no-op until it does — which is what `resumeAmbience` is for.
  if (ac.state === 'suspended') void ac.resume()

  const master = ac.createGain()
  master.gain.setValueAtTime(0.0001, ac.currentTime)
  master.gain.linearRampToValueAtTime(level, ac.currentTime + FADE)
  master.connect(ac.destination)

  playing = { id, master, teardowns: ROOMS[id](ac, master) }
}

export function stopAmbience(): void {
  const ac = sharedAudioContext()
  wanted = { id: 'none', volume: 0 }
  if (playing && ac) fadeOutAndStop(playing, ac)
  playing = null
}

/**
 * Tries again after a user gesture.
 *
 * A context created before the reader has touched anything is suspended, and
 * a room chosen in a previous session cannot legally start on load. Called
 * from the first interaction, this picks up where the browser refused.
 */
export function resumeAmbience(): void {
  if (wanted.id === 'none') return
  const ac = sharedAudioContext()
  if (!ac) return
  if (ac.state === 'suspended') void ac.resume()
  if (!playing) setAmbience(wanted.id, wanted.volume)
}

/** Whether a room is currently sounding — used only by the settings preview. */
export function ambiencePlaying(): AmbienceId {
  return playing?.id ?? 'none'
}
