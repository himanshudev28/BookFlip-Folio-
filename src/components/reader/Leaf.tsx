import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { motion, useTransform, type MotionValue } from 'motion/react'
import { disposeSlices, sliceCanvas } from '@/lib/pdf/sliceCanvas'
import type { FlipSpec } from '@/lib/flip'

interface LeafProps {
  /** Rendered bitmap of the page facing the reader at progress 0. */
  frontCanvas: HTMLCanvasElement | null
  /** Rendered bitmap of the page revealed at progress 1. */
  backCanvas: HTMLCanvasElement | null
  width: number
  height: number
  /** 0 = lying flat on the right, 1 = lying flat on the left. */
  progress: MotionValue<number>
  /** Distance from the container's left edge to the spine, in CSS pixels. */
  left: number
  /** The chosen page-turn style, already resolved against motion preferences. */
  spec: FlipSpec
  /**
   * False in single-page mode, where there is no facing page for the sheet to
   * land on. A sliding sheet then leaves the screen instead of handing over.
   */
  hasFacingPage: boolean
}

/**
 * A single sheet of the book, mid-turn.
 *
 * The sheet is always hinged at the spine on its left edge and travels between
 * flat-right (progress 0) and flat-left (progress 1). A backward turn is not a
 * separate geometry — it is this same sheet played from 1 back to 0, which is
 * why there is only one implementation here rather than a mirrored twin.
 *
 * What the sheet *does* over that journey is the style's business, and comes
 * in entirely as numbers on `spec`:
 *
 *   - `kind: 'rotate'` swings it about the spine. The bend comes from nesting:
 *     strip 0 hangs off the spine, strip 1 off strip 0, and so on, each adding
 *     a little more rotation. Because the strips are nested those rotations
 *     accumulate, so the sheet curves away from the spine instead of swinging
 *     as a rigid plane. With `slices: 1` the nesting collapses and the sheet
 *     swings as one board — which is exactly the hardcover style.
 *   - `kind: 'slide'` translates it across the spine instead, and hands over
 *     from front face to back face halfway through rather than relying on
 *     backface culling, since nothing ever turns around.
 *
 * Everything is driven by MotionValues straight onto `transform` and
 * `opacity`. Nothing in this subtree re-renders during a turn, and no layout
 * property is animated — the whole thing stays on the compositor.
 */
export function Leaf({ frontCanvas, backCanvas, width, height, progress, left, spec, hasFacingPage }: LeafProps) {
  const slices = Math.max(1, spec.slices)
  const stripWidth = width / slices
  const sliding = spec.kind === 'slide'

  // Cut both faces into strips once per turn, not per frame.
  //
  // Done synchronously in a memo, so the sheet's very first painted frame
  // already has its artwork. Building the strips in an effect instead meant
  // the leaf mounted empty and filled in a moment later — a blank flash of
  // paper at the start of every single turn, which reads as the book
  // "refreshing" rather than a page lifting.
  //
  // Even at `slices: 1` this is a copy, not the cached canvas itself, and that
  // is deliberate: a canvas element can only be in one place in the DOM, and
  // the page under the sheet is frequently the very same page as its back
  // face. Adopting the original would tear it out of the spread beneath.
  //
  // Disposal is the subtle part. Strips must NOT be released in an effect
  // cleanup: StrictMode double-invokes effects while memos are computed once,
  // so the cleanup would destroy the very canvases the second mount goes on to
  // use — and a zero-sized canvas holding an opaque context paints solid
  // black. Instead the previous set is released when a new one supersedes it.
  // Whatever is live when the sheet unmounts is simply dropped; detached
  // canvases are ordinary garbage.
  const { frontSlices, backSlices } = useMemo(
    () => ({
      frontSlices: frontCanvas && frontCanvas.width > 0 ? sliceCanvas(frontCanvas, slices) : [],
      backSlices: backCanvas && backCanvas.width > 0 ? sliceCanvas(backCanvas, slices) : [],
    }),
    [frontCanvas, backCanvas, slices],
  )

  // Release the previous strips only when they have genuinely been replaced.
  //
  // The comparison is by array identity, and that is the whole point: in dev,
  // StrictMode re-invokes this effect for the *same* memoised strips, so a
  // check like "did I record something last time?" would see the strips it had
  // just recorded, treat them as superseded, and destroy the canvases still on
  // screen — painting the turning sheet solid black.
  const previous = useRef<{ front: HTMLCanvasElement[]; back: HTMLCanvasElement[] } | null>(null)
  useEffect(() => {
    const prior = previous.current
    previous.current = { front: frontSlices, back: backSlices }
    if (prior && (prior.front !== frontSlices || prior.back !== backSlices)) {
      disposeSlices([...prior.front, ...prior.back])
    }
  }, [frontSlices, backSlices])

  /** Zero at either rest position, one at the top of the swing. */
  const swing = useTransform(progress, (p) => Math.sin(Math.PI * clamp01(p)))

  // Base travel of the whole sheet. A rotating sheet swings about the spine; a
  // sliding one is carried across it, with a slight dip and lift so it reads as
  // a sheet skating over the book rather than a rectangle being scrolled.
  const baseRotate = useTransform(progress, [0, 1], [0, -180])
  const slideX = useTransform(progress, (p) => -width * clamp01(p))
  const slideY = useTransform(swing, (s) => -s * height * 0.014)
  const slideScale = useTransform(swing, (s) => 1 - s * 0.03)

  // Bend envelope: zero when the sheet lies flat either side, greatest halfway
  // through the turn — a sheet only bows while it is being lifted.
  const bend = useTransform(swing, (s) => s * spec.bend)

  // A sliding sheet never turns around, so backface culling cannot do the
  // hand-over from front to back — the faces dissolve into each other instead.
  //
  // The dissolve is deliberately generous. A quick swap near the midpoint pops,
  // because the sheet is straddling the spine in full view at that moment and
  // nothing hides the substitution; a long, offset dissolve reads as the page
  // resolving into the next one, which is the whole idea of a flat turn. It
  // happens over an opaque sheet of paper (see `backdrop` below) so the spread
  // underneath never shows through the middle of it.
  //
  // Single-page mode has no facing page to land on, so there is no hand-over at
  // all: the sheet simply glides off and fades, revealing the page beneath.
  const frontOpacity = useTransform(
    progress,
    sliding && !hasFacingPage ? [0, 0.42, 0.92] : [0, 0.3, 0.62],
    [1, 1, 0],
  )
  const backOpacity = useTransform(progress, [0, 0.36, 0.72], [0, 0, hasFacingPage ? 1 : 0])

  // Total of the increment weights, so the free edge bends by exactly spec.bend.
  const weightTotal = (slices * (slices - 1)) / 2 || 1

  // Build from the outermost strip inwards, so each becomes the child of the
  // strip nearer the spine and inherits its rotation.
  let tree: React.ReactNode = null
  for (let k = slices - 1; k >= 0; k--) {
    tree = (
      <Strip
        key={k}
        index={k}
        count={slices}
        stripWidth={stripWidth}
        height={height}
        rotate={k === 0 && !sliding ? baseRotate : undefined}
        bend={bend}
        weight={k === 0 ? 0 : k / weightTotal}
        frontCanvas={frontSlices[k] ?? null}
        backCanvas={backSlices[slices - 1 - k] ?? null}
        swing={swing}
        spec={spec}
        sliding={sliding}
        frontOpacity={sliding ? frontOpacity : undefined}
        backOpacity={sliding ? backOpacity : undefined}
        backdrop={sliding && hasFacingPage}
      >
        {tree}
      </Strip>
    )
  }

  return (
    <div
      aria-hidden
      style={{
        position: 'absolute',
        top: 0,
        left,
        width,
        height,
        transformStyle: 'preserve-3d',
        pointerEvents: 'none',
        zIndex: 20,
      }}
    >
      {/* Nothing to cast onto in single-page mode: there is no facing page,
          only the desk the book sits on. */}
      {spec.castShadow > 0 && hasFacingPage && (
        <CastShadow
          width={width}
          height={height}
          swing={swing}
          slideX={slideX}
          strength={spec.castShadow}
          sliding={sliding}
        />
      )}
      {sliding ? (
        <motion.div
          style={{
            position: 'absolute',
            inset: 0,
            transformStyle: 'preserve-3d',
            x: slideX,
            y: slideY,
            scale: slideScale,
          }}
        >
          {tree}
        </motion.div>
      ) : (
        tree
      )}
    </div>
  )
}

/**
 * The shadow the sheet throws onto whatever is underneath it.
 *
 * A swinging sheet casts across the page it is about to land on: the shadow is
 * anchored at the spine and sweeps out as the sheet reaches the top of its arc.
 * A sliding sheet has no arc, so instead it drags a soft edge shadow along with
 * it — the only cue that one sheet is above the other.
 */
function CastShadow({
  width,
  height,
  swing,
  slideX,
  strength,
  sliding,
}: {
  width: number
  height: number
  swing: MotionValue<number>
  slideX: MotionValue<number>
  strength: number
  sliding: boolean
}) {
  const opacity = useTransform(swing, (s) => s * strength)
  const scaleX = useTransform(swing, (s) => 0.35 + 0.65 * s)

  if (sliding) {
    return (
      <motion.div
        style={{
          position: 'absolute',
          top: 0,
          left: -34,
          width: 34,
          height,
          x: slideX,
          opacity: strength,
          background: 'linear-gradient(to left, rgb(var(--shadow-color) / 0.5), transparent)',
          pointerEvents: 'none',
          zIndex: 0,
        }}
      />
    )
  }

  return (
    <motion.div
      style={{
        position: 'absolute',
        top: 0,
        left: -width,
        width,
        height,
        // Anchored at the spine, because that is where the sheet is hinged and
        // therefore where its shadow stays pinned throughout the swing.
        transformOrigin: 'right center',
        scaleX,
        opacity,
        background: 'linear-gradient(to left, rgb(var(--shadow-color) / 0.55), rgb(var(--shadow-color) / 0) 78%)',
        pointerEvents: 'none',
        zIndex: 0,
      }}
    />
  )
}

interface StripProps {
  index: number
  count: number
  stripWidth: number
  height: number
  /** Only strip 0 of a rotating sheet carries the base swing. */
  rotate?: MotionValue<number>
  bend: MotionValue<number>
  weight: number
  frontCanvas: HTMLCanvasElement | null
  backCanvas: HTMLCanvasElement | null
  swing: MotionValue<number>
  spec: FlipSpec
  sliding: boolean
  frontOpacity?: MotionValue<number>
  backOpacity?: MotionValue<number>
  /** Opaque paper behind the faces, so a crossfade cannot be seen through. */
  backdrop?: boolean
  children?: React.ReactNode
}

function Strip({
  index,
  count,
  stripWidth,
  height,
  rotate,
  bend,
  weight,
  frontCanvas,
  backCanvas,
  swing,
  spec,
  sliding,
  frontOpacity,
  backOpacity,
  backdrop,
  children,
}: StripProps) {
  // Strip 0 swings by the full sheet angle; the rest add their share of bend
  // on top of whatever their parent has already rotated by.
  const own = useTransform(bend, (b) => b * weight)
  const angle = rotate ?? own

  // Shading envelope: strongest halfway through the swing, gone at either end.
  const frontShade = useTransform(swing, (s) => s * spec.shade)
  // Specular ridge: paper is not matte, and a bright band travelling across
  // the curl is most of what sells the bend as a curved surface rather than a
  // flat plane that happens to be shaded. A hardback board takes a harder,
  // glossier version of the same treatment; a sliding sheet takes none.
  const sheen = useTransform(swing, (s) => s * spec.sheen)
  // The reverse of the sheet keeps a little shadow even once it has landed.
  const backShade = useTransform(swing, (s) => (0.22 + 0.78 * s) * spec.shade)

  return (
    <motion.div
      style={{
        position: 'absolute',
        top: 0,
        left: index === 0 ? 0 : stripWidth,
        width: stripWidth + (index === count - 1 ? 0 : 0.5),
        height,
        transformOrigin: 'left center',
        transformStyle: 'preserve-3d',
        rotateY: angle,
      }}
    >
      {backdrop && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'var(--paper)',
            boxShadow: '0 6px 20px rgb(var(--shadow-color) / 0.28)',
          }}
        />
      )}
      <Face
        canvas={frontCanvas}
        width={stripWidth}
        height={height}
        shade={frontShade}
        from={darknessAt(index / count)}
        to={darknessAt((index + 1) / count)}
        sheen={sheen}
        sheenAt={sheenAt(index / count, (index + 1) / count)}
        opacity={frontOpacity}
        flat={sliding}
      />
      <Face
        canvas={backCanvas}
        width={stripWidth}
        height={height}
        shade={backShade}
        from={darknessAt(index / count)}
        to={darknessAt((index + 1) / count)}
        sheen={sheen}
        sheenAt={sheenAt(index / count, (index + 1) / count)}
        opacity={backOpacity}
        flat={sliding}
        back
      />
      {children}
    </motion.div>
  )
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v))
}

/**
 * Darkness of the sheet at a given fraction of its width, measured from the
 * spine. A single curve shared by every strip: because neighbouring strips
 * sample it at their shared boundary, their gradients meet at identical values
 * and the sheet shades as one continuous surface instead of four flat bands.
 */
function darknessAt(t: number): number {
  return 0.04 + 0.32 * t * t
}

/**
 * Strength of the specular ridge across one strip.
 *
 * The highlight sits about a third of the way out from the spine, where a
 * lifted sheet's curvature turns it toward the light. Sampled at both strip
 * edges so neighbours meet at the same value, exactly as the shading does.
 */
function sheenAt(from: number, to: number): [number, number] {
  const at = (t: number) => Math.exp(-Math.pow((t - 0.34) / 0.22, 2))
  return [at(from), at(to)]
}

function Face({
  canvas,
  width,
  height,
  shade,
  from,
  to,
  sheen,
  sheenAt: sheenEdges,
  opacity,
  flat = false,
  back = false,
}: {
  canvas: HTMLCanvasElement | null
  width: number
  height: number
  shade: MotionValue<number>
  from: number
  to: number
  sheen: MotionValue<number>
  sheenAt: [number, number]
  /** Set only for the sliding style, where the hand-over is a crossfade. */
  opacity?: MotionValue<number>
  /** A sliding sheet never turns around: no mirroring, no backface culling. */
  flat?: boolean
  back?: boolean
}) {
  const host = useRef<HTMLDivElement>(null)

  // Layout effect, not a passive one. A passive effect runs *after* paint, so
  // the sheet's very first frame would be drawn with no artwork on it — one
  // blank flash at the start of every single turn, which is exactly what makes
  // a page turn look like the book reloading.
  useLayoutEffect(() => {
    const node = host.current
    if (!node) return
    // Guard: a zero-sized canvas with an opaque context renders as solid
    // black, which is far worse than showing bare paper for one frame.
    if (canvas && canvas.width > 0 && canvas.height > 0) {
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      canvas.style.display = 'block'
      node.replaceChildren(canvas)
    } else {
      node.replaceChildren()
    }
    return () => node.replaceChildren()
  }, [canvas, width, height])

  // Mirroring is what makes the reverse of a rotating sheet line up; a sliding
  // sheet is only ever seen from the front, so mirroring it would print its
  // back page backwards.
  const mirrored = back && !flat

  return (
    <motion.div
      style={{
        position: 'absolute',
        inset: 0,
        width,
        height,
        overflow: 'hidden',
        backfaceVisibility: flat ? undefined : 'hidden',
        WebkitBackfaceVisibility: flat ? undefined : 'hidden',
        background: 'var(--paper)',
        transform: mirrored ? 'rotateY(180deg)' : undefined,
        opacity,
        zIndex: flat && back ? 1 : undefined,
      }}
    >
      <div ref={host} style={{ position: 'absolute', inset: 0, lineHeight: 0 }} />
      <motion.div
        style={{
          position: 'absolute',
          inset: 0,
          // Reversed on the back, because rotateY(180deg) mirrors the face and
          // the shadow must still deepen away from the spine.
          background: `linear-gradient(to ${mirrored ? 'left' : 'right'}, rgba(26,18,6,${from.toFixed(3)}), rgba(26,18,6,${to.toFixed(3)}))`,
          opacity: shade,
          pointerEvents: 'none',
        }}
      />
      <motion.div
        style={{
          position: 'absolute',
          inset: 0,
          background: `linear-gradient(to ${mirrored ? 'left' : 'right'}, rgba(255,252,244,${sheenEdges[0].toFixed(3)}), rgba(255,252,244,${sheenEdges[1].toFixed(3)}))`,
          mixBlendMode: 'soft-light',
          opacity: sheen,
          pointerEvents: 'none',
        }}
      />
    </motion.div>
  )
}
