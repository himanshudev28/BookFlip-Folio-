import type { AnimationMode, FlipStyle } from '@/types'

/**
 * Page-turn styles.
 *
 * `animationMode` answers "how much motion", which is an accessibility and
 * performance question. This answers a different one: *what kind* of book is
 * this — a paperback whose sheets bow as they lift, a hardback whose boards
 * swing rigidly, or a screen that simply slides. Keeping the two axes separate
 * means a reader on reduce-motion still gets the style they chose, played
 * plainly, rather than being silently moved to a different book.
 *
 * Everything a style changes is data, not a code path: the same sheet renderer
 * reads these numbers. Adding a fourth style is a matter of adding a row.
 */
export interface FlipSpec {
  /**
   * Which renderer draws the sheet.
   *
   * `strips` is the CSS/compositor sheet in `Leaf.tsx`: cheap, universal, and
   * limited to bending about the spine. `gl` is the deformed mesh in
   * `lib/gl/pageFlip.ts`, which is the only one that can fold diagonally and so
   * the only one that can peel a corner.
   */
  renderer: 'strips' | 'gl'
  /** How the sheet moves: swung about the spine, or slid across it. */
  kind: 'rotate' | 'slide'
  /** Vertical strips the sheet is cut into. 1 is a rigid plane. */
  slices: number
  /** Peak bow of the sheet, in degrees, accumulated across the strips. */
  bend: number
  /** Strength of the specular ridge travelling over the curl. */
  sheen: number
  /** Multiplier on the shading that deepens away from the spine. */
  shade: number
  /** Opacity of the shadow the sheet throws onto the page beneath it. */
  castShadow: number
  /** Camera depth, as a multiple of the book's width. Larger is flatter. */
  perspective: number
  /**
   * `gl` only: peak radius of the crease, as a fraction of page width.
   *
   * Small is a sharp fold; large is a lazy bow. It is scaled to zero at both
   * ends of a turn, so this is the value it reaches halfway through.
   */
  curlRadius: number
  /** How a released or button-driven turn settles. */
  spring: { stiffness: number; damping: number; mass: number }
}

export const FLIP_STYLES: Array<{ value: FlipStyle; label: string; hint: string }> = [
  { value: 'premium', label: 'Premium', hint: 'True fold — peel from a corner' },
  { value: 'curl', label: 'Curl', hint: 'Paper bows as it lifts' },
  { value: 'hard', label: 'Hardcover', hint: 'Rigid boards, decisive snap' },
  { value: 'slide', label: 'Slide', hint: 'Flat glide — lightest on battery' },
]

const SPECS: Record<FlipStyle, FlipSpec> = {
  /**
   * The real thing: a sheet that folds rather than one that swings.
   *
   * Alone among the styles it is drawn on the GPU, because it is alone in
   * needing a fold line that is not parallel to the spine — which is what lets
   * the reader take hold of a corner and peel it back diagonally.
   *
   * The lighting is genuine too: the shading and the gloss come from the
   * surface normal at each pixel rather than from a gradient tuned to look like
   * one, so the highlight travels correctly over a fold at any angle instead of
   * only over a fold that happens to be vertical.
   */
  premium: {
    renderer: 'gl',
    kind: 'rotate',
    // The mesh is not cut into strips; the crease is where the bending happens.
    slices: 1,
    bend: 0,
    sheen: 0.34,
    shade: 1,
    castShadow: 0.34,
    perspective: 1.5,
    curlRadius: 0.15,
    spring: { stiffness: 210, damping: 29, mass: 1 },
  },

  /** A paperback: the sheet bows as it lifts and flattens as it lands. */
  curl: {
    renderer: 'strips',
    kind: 'rotate',
    slices: 6,
    bend: 22,
    sheen: 0.5,
    shade: 1,
    castShadow: 0.2,
    perspective: 1.4,
    curlRadius: 0.14,
    spring: { stiffness: 220, damping: 30, mass: 1.05 },
  },
  /**
   * A hardback board. No bow at all — the give in the paper is what a case
   * binding removes — so the realism has to come from elsewhere: a flatter
   * camera, a harder gloss sweeping over the board, and a heavy shadow thrown
   * across the page it is landing on. It settles with more weight behind it.
   */
  hard: {
    renderer: 'strips',
    kind: 'rotate',
    slices: 1,
    bend: 0,
    sheen: 0.95,
    shade: 1.35,
    castShadow: 0.46,
    perspective: 2.6,
    curlRadius: 0.04,
    spring: { stiffness: 300, damping: 33, mass: 1.35 },
  },
  /**
   * Not a book at all: the page glides across the spine and hands over to the
   * one beneath. No 3D, no strips, no per-frame shading — one transform on one
   * element, which is what makes it the style to choose on a slow device.
   */
  slide: {
    renderer: 'strips',
    kind: 'slide',
    slices: 1,
    bend: 0,
    sheen: 0,
    shade: 0.45,
    castShadow: 0.34,
    perspective: 3.2,
    curlRadius: 0,
    spring: { stiffness: 330, damping: 38, mass: 0.9 },
  },
}

export function flipSpec(style: FlipStyle): FlipSpec {
  return SPECS[style] ?? SPECS.curl
}

/**
 * The spec as it should actually be played, once the reader's motion
 * preferences have had their say.
 *
 * "Reduced" keeps the style's identity — a hardcover still swings, a slide
 * still slides — and only drops what is expensive or busy: the sheet stops
 * being cut into strips, the bow goes, and the gloss and cast shadow are
 * halved. `off` is handled upstream, where no sheet is mounted at all.
 */
export function resolveFlipSpec(style: FlipStyle, animationMode: AnimationMode, reducedMotion: boolean): FlipSpec {
  const spec = flipSpec(style)
  if (animationMode !== 'reduced' && !reducedMotion) return spec
  return {
    ...spec,
    // Simplified means simplified: a reader who has asked for less motion, or
    // whose device is struggling, should not be handed a shader and a redraw
    // every frame. Premium degrades to a plain swing like everything else.
    renderer: 'strips',
    slices: 1,
    bend: 0,
    sheen: spec.sheen * 0.3,
    castShadow: spec.castShadow * 0.5,
  }
}

/**
 * The same style, drawn by the strip renderer.
 *
 * Used when a style asks for the GPU and the device cannot provide it — an old
 * browser, a blocklisted driver, a machine that has run out of WebGL contexts.
 * The reader keeps the style they chose, played as well as this device can play
 * it, rather than being silently moved to a different one. The strip count is
 * pushed well past the paperback's six, since without a shader the smoothness
 * of the bend is the only thing left to spend on.
 */
export function stripsFallback(spec: FlipSpec): FlipSpec {
  if (spec.renderer === 'strips') return spec
  return {
    ...spec,
    renderer: 'strips',
    slices: 16,
    bend: 26,
    sheen: 0.55,
  }
}
