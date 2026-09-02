/**
 * The sound of a page turning.
 *
 * A real recording — `assets/page-turn.wav`, a single book paging from Mixkit,
 * trimmed to the two clean takes the original file contained (the raw 2.6s
 * source has a second of dead air between them, so playing it whole would
 * fire one flip, then a long silence, then another).
 *
 * The two takes are kept in one buffer and chosen at random per turn, which is
 * what stops repeated paging from sounding like a loop. `intensity` then tilts
 * the playback rate and the low-pass, so a slow drag is duller and slower than
 * a decisive flick even though both are the same recording.
 *
 * Layout of the buffer, in seconds:
 *
 *     0.00  take A  ....  0.58 | 0.58  take B  ....  1.31
 *
 * The synthesised turn below is retained as a fallback for the one case the
 * sample cannot cover: a first-ever visit with no connection, before the
 * service worker has precached the asset.
 */

import sampleUrl from '@/assets/page-turn.wav?url'

let ctx: AudioContext | null = null

/**
 * The one AudioContext the app has.
 *
 * Shared with `src/lib/ambience.ts` deliberately. Browsers cap how many audio
 * contexts a page may create, and two of them means two independent
 * suspend/resume states — so the rain would keep going after a page turn had
 * quietly unlocked audio, or not start at all.
 */
export function sharedAudioContext(): AudioContext | null {
  return context()
}

function context(): AudioContext | null {
  if (ctx) return ctx
  const Ctor = window.AudioContext ?? (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  try {
    ctx = new Ctor()
  } catch {
    return null
  }
  return ctx
}

/** The two takes in the sample, as `[offset, duration]` in seconds. */
const TAKES: ReadonlyArray<readonly [number, number]> = [
  [0, 0.58],
  [0.58, 0.73],
]

/** Index of the last take played, so the same one never fires twice running. */
let lastTake = -1

/** The decoded sample: `null` until it loads, `false` once loading has failed. */
let sample: AudioBuffer | null | false = null
let decoding: Promise<void> | null = null

/**
 * Fetches and decodes the sample.
 *
 * Decoding needs a context, and a context created outside a user gesture is
 * born suspended — which is fine, `decodeAudioData` works on a suspended
 * context, so the sample can be ready well before the first page is turned.
 */
function load(ac: BaseAudioContext): Promise<void> {
  if (decoding) return decoding
  decoding = fetch(sampleUrl)
    .then((r) => {
      if (!r.ok) throw new Error(`page-turn sample: ${r.status}`)
      return r.arrayBuffer()
    })
    .then((bytes) => ac.decodeAudioData(bytes))
    .then((buffer) => {
      sample = buffer
    })
    .catch(() => {
      // Fall back to synthesis rather than turning pages in silence.
      sample = false
    })
  return decoding
}

/**
 * Warms the sample up ahead of the first turn.
 *
 * Called on the first pointer or key event anywhere in the app: by the time
 * anyone has opened a book and reached for the page, the buffer is decoded and
 * the first flip sounds like every one after it.
 */
export function primePageTurn(): void {
  const ac = context()
  if (ac) void load(ac)
}

if (typeof window !== 'undefined') {
  const warm = () => primePageTurn()
  window.addEventListener('pointerdown', warm, { once: true, passive: true })
  window.addEventListener('keydown', warm, { once: true, passive: true })
}

/**
 * Pink noise via Paul Kellett's filter — roughly −3dB per octave, which is far
 * closer to a physical rustle than flat white noise.
 */
const buffers = new WeakMap<BaseAudioContext, AudioBuffer>()

function pinkBuffer(ac: BaseAudioContext): AudioBuffer {
  const cached = buffers.get(ac)
  if (cached) return cached
  const frames = Math.floor(ac.sampleRate * 1.2)
  const buffer = ac.createBuffer(1, frames, ac.sampleRate)
  const d = buffer.getChannelData(0)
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

  // Normalise to near full scale. Kellett's filter sums to roughly ±3, and
  // leaving it unscaled (or guessing at a divisor) means every gain below is
  // multiplying an almost-silent signal — which is exactly how this ended up
  // playing at 4% of its intended level.
  let peak = 0
  for (let i = 0; i < frames; i++) peak = Math.max(peak, Math.abs(d[i]))
  if (peak > 0) {
    const scale = 0.95 / peak
    for (let i = 0; i < frames; i++) d[i] *= scale
  }

  buffers.set(ac, buffer)
  return buffer
}

/**
 * Plays a page turn.
 *
 * `intensity` 0–1 stands for how briskly the page was moved: it picks the
 * playback rate, the loudness and how much top end survives, so a slow drag
 * whispers and a decisive flick snaps.
 */
export function playPageTurn(intensity = 1, volume = 0.5): void {
  const ac = context()
  if (!ac || volume <= 0) return
  // `resume` exists on OfflineAudioContext too but throws there, so this is
  // guarded on the context actually being a live one.
  if (ac.state === 'suspended' && typeof ac.resume === 'function' && 'baseLatency' in ac) {
    void ac.resume()
  }

  const strength = Math.min(1, Math.max(0.2, intensity))

  if (sample) {
    playSample(ac, sample, strength, volume)
    return
  }

  // Not decoded yet (or it never will be): synthesise this one, and start the
  // load so the next turn has the recording.
  if (sample === null) void load(ac)

  const now = ac.currentTime + 0.005
  const out = ac.createGain()
  out.gain.value = 1
  out.connect(ac.destination)

  buildPageTurn(ac, out, now, strength, volume * 0.4)

  // Tear the little graph down once it has rung out.
  window.setTimeout(() => out.disconnect(), 900)
}

/** Plays one of the recorded takes, tilted by how hard the page was moved. */
function playSample(ac: AudioContext, buffer: AudioBuffer, strength: number, volume: number): void {
  // Never the same take twice running — that is what betrays a sample.
  let take = Math.floor(Math.random() * TAKES.length)
  if (TAKES.length > 1 && take === lastTake) take = (take + 1) % TAKES.length
  lastTake = take
  const [offset, duration] = TAKES[take]

  const at = ac.currentTime + 0.005
  const src = ac.createBufferSource()
  src.buffer = buffer
  // A brisk flick is over sooner and sits a little higher; a slow drag drops
  // below the recorded pitch. The jitter keeps consecutive turns from matching.
  src.playbackRate.value = 0.9 + 0.24 * strength + (Math.random() * 0.06 - 0.03)

  // Paper moved slowly has less air in it, so the top end comes off with the
  // speed rather than the whole thing simply getting quieter.
  const lp = ac.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 2600 + 13400 * strength
  lp.Q.value = 0.4

  const gain = ac.createGain()
  const peak = volume * (0.45 + 0.55 * strength)
  gain.gain.setValueAtTime(peak, at)
  // The takes already end in their own decay; this only catches the tail if a
  // fast playback rate runs past it.
  gain.gain.setTargetAtTime(0.0001, at + duration / src.playbackRate.value - 0.03, 0.02)

  src.connect(lp).connect(gain).connect(ac.destination)
  src.start(at, offset, duration)
  src.onended = () => {
    src.disconnect()
    lp.disconnect()
    gain.disconnect()
  }
}

/**
 * Builds the synthesised fallback page turn onto any context.
 *
 * Used only when the recording is not available: the first turn of a session
 * before the buffer has decoded, or a first-ever visit made offline.
 *
 * Split out from `playPageTurn` so the synthesis can be rendered into an
 * `OfflineAudioContext` and measured — peak level, duration, how many crackle
 * transients actually survive. Judging a synthesised sound purely by ear is
 * how it ends up shipping at 4% of its intended volume without anyone noticing.
 */
export function buildPageTurn(
  ac: BaseAudioContext,
  destination: AudioNode,
  at: number,
  strength: number,
  level: number,
): void {
  whoosh(ac, destination, at, strength, level)
  crackle(ac, destination, at, strength, level)
  settle(ac, destination, at + 0.13 + 0.04 * (1 - strength), strength, level)
}

/** The sheet sweeping through air: a band that opens then closes as it flattens. */
function whoosh(ac: BaseAudioContext, dest: AudioNode, at: number, strength: number, level: number): void {
  const dur = 0.3 + 0.07 * strength
  const src = ac.createBufferSource()
  src.buffer = pinkBuffer(ac)
  src.playbackRate.value = 0.9 + Math.random() * 0.25

  const band = ac.createBiquadFilter()
  band.type = 'bandpass'
  band.Q.value = 0.55
  const peak = 900 + 700 * strength
  band.frequency.setValueAtTime(peak * 0.55, at)
  band.frequency.exponentialRampToValueAtTime(peak, at + 0.06)
  band.frequency.exponentialRampToValueAtTime(320, at + dur)

  const gain = ac.createGain()
  // Swells rather than simply decaying — the sheet is fastest mid-arc, not at
  // the instant it is released. The tail uses setTargetAtTime rather than a
  // ramp: an exponential ramp to near-zero collapses the sound in a fraction
  // of the nominal duration, which left the whole turn audible for under a
  // tenth of a second.
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(0.85 * strength * level, at + 0.05)
  gain.gain.setTargetAtTime(0.0001, at + 0.085, 0.085)

  src.connect(band).connect(gain).connect(dest)
  src.start(at, Math.random() * 0.5, dur + 0.05)
  src.stop(at + dur + 0.05)
  src.onended = () => {
    src.disconnect()
    band.disconnect()
    gain.disconnect()
  }
}

/**
 * The fibre crackle.
 *
 * A scatter of very short, bright grains across the sweep. This is the part
 * that makes it read as paper rather than as wind, and it has to be irregular
 * — evenly spaced grains sound like a machine.
 */
function crackle(ac: BaseAudioContext, dest: AudioNode, at: number, strength: number, level: number): void {
  const grains = Math.round(9 + 11 * strength)
  const spread = 0.24 + 0.06 * strength

  for (let i = 0; i < grains; i++) {
    // Bunched toward the start, where the sheet is releasing from the block.
    const t = at + Math.pow(Math.random(), 1.7) * spread
    const dur = 0.004 + Math.random() * 0.011

    const src = ac.createBufferSource()
    src.buffer = pinkBuffer(ac)
    src.playbackRate.value = 1.4 + Math.random() * 1.4

    const hp = ac.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 1800 + Math.random() * 3200
    hp.Q.value = 0.7

    const gain = ac.createGain()
    const peak = (0.1 + Math.random() * 0.24) * strength * level
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.0015)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)

    src.connect(hp).connect(gain).connect(dest)
    src.start(t, Math.random() * 0.9, dur + 0.02)
    src.stop(t + dur + 0.02)
    src.onended = () => {
      src.disconnect()
      hp.disconnect()
      gain.disconnect()
    }
  }
}

/** The dull thap of the sheet meeting the other half of the book. */
function settle(ac: BaseAudioContext, dest: AudioNode, at: number, strength: number, level: number): void {
  const dur = 0.16
  const src = ac.createBufferSource()
  src.buffer = pinkBuffer(ac)
  src.playbackRate.value = 0.55

  const lp = ac.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 620
  lp.Q.value = 0.4

  const gain = ac.createGain()
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(0.42 * strength * level, at + 0.008)
  gain.gain.setTargetAtTime(0.0001, at + 0.02, 0.05)

  src.connect(lp).connect(gain).connect(dest)
  src.start(at, Math.random() * 0.6, dur + 0.03)
  src.stop(at + dur + 0.03)
  src.onended = () => {
    src.disconnect()
    lp.disconnect()
    gain.disconnect()
  }
}
