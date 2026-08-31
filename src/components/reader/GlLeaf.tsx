import { useEffect, useLayoutEffect, useRef } from 'react'
import type { MotionValue } from 'motion/react'
import { acquirePageFlipSurface, cornerFor, type FoldParams, type PageFlipRenderer } from '@/lib/gl/pageFlip'
import type { FlipSpec } from '@/lib/flip'

interface GlLeafProps {
  frontCanvas: HTMLCanvasElement | null
  backCanvas: HTMLCanvasElement | null
  width: number
  height: number
  /** Distance from the container's left edge to the spine, in CSS px. */
  left: number
  /** 0 = lying flat on the right, 1 = lying flat on the left. */
  progress: MotionValue<number>
  /** The reader's vertical drag, in page heights. This is the corner peel. */
  peel: MotionValue<number>
  /** Where along the fore edge the sheet is held, 0 = top, 1 = bottom. */
  grab: number
  spec: FlipSpec
  /** Called if this device cannot draw the sheet, so the turn can fall back. */
  onUnsupported: () => void
}

/**
 * Room around the page for the parts of a turn that leave it: the sheet swings
 * a full page-width past the spine, the crease arches out of the top and bottom
 * on a diagonal peel, and the shadow reaches further than either.
 */
const PAD_X = 0.14
const PAD_Y = 0.12

/**
 * The premium sheet.
 *
 * Everything about how the paper behaves is in `lib/gl/pageFlip.ts`; this is
 * only the bridge between a React tree and a redraw loop.
 *
 * The canvas is not this component's own. It belongs to a surface that outlives
 * every turn and is re-parented into whichever sheet is mounted, because a
 * WebGL context per page turn is a shader compile per page turn. What this
 * component owns is the loop and the teardown of the picture, not the context.
 *
 * The loop is unconditional for as long as the sheet is mounted, rather than
 * being woken by changes to `progress`. A sheet exists only during a turn — a
 * few hundred milliseconds — and during that turn there is a new frame every
 * frame, so subscribing would add bookkeeping to discover something already
 * known. Nothing in this subtree re-renders while it runs: the MotionValues are
 * read inside the loop and never become state.
 */
export function GlLeaf({
  frontCanvas,
  backCanvas,
  width,
  height,
  left,
  progress,
  peel,
  grab,
  spec,
  onUnsupported,
}: GlLeafProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const rendererRef = useRef<PageFlipRenderer | null>(null)

  const padX = width * PAD_X
  const padY = height * PAD_Y
  const canvasWidth = width * 2 + padX * 2
  const canvasHeight = height + padY * 2
  const originX = padX + width // the spine, within the canvas
  const originY = padY

  // Layout effect and not a passive one: the sheet's first painted frame has to
  // already have the page on it. Anything that arrives after paint is a blank
  // flash at the start of every turn, which reads as the book reloading rather
  // than a page lifting — the same reasoning as the strip renderer's slicing.
  useLayoutEffect(() => {
    const host = hostRef.current
    if (!host) return

    const surface = acquirePageFlipSurface()
    if (!surface) {
      onUnsupported()
      return
    }

    const { canvas, renderer } = surface
    canvas.style.position = 'absolute'
    canvas.style.inset = '0'
    canvas.style.width = `${canvasWidth}px`
    canvas.style.height = `${canvasHeight}px`
    canvas.style.pointerEvents = 'none'
    host.appendChild(canvas)

    renderer.setTextures({ front: frontCanvas, back: backCanvas })
    rendererRef.current = renderer

    return () => {
      rendererRef.current = null
      // The picture goes, the context stays. Leaving the last frame of a turn
      // sitting in the buffer would flash it back up the moment the canvas is
      // re-parented into the next one.
      renderer.clear()
      canvas.remove()
    }
  }, [frontCanvas, backCanvas, canvasWidth, canvasHeight, onUnsupported])

  useEffect(() => {
    let frame = 0

    const render = () => {
      frame = requestAnimationFrame(render)
      const renderer = rendererRef.current
      if (!renderer) return

      // Capped at 2: past that the drawing buffer grows quadratically for a
      // difference nobody can see on a page-sized quad.
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      renderer.resize(canvasWidth, canvasHeight, dpr)

      const p = progress.get()
      const grabY = height * grab
      const corner = cornerFor(p, width, height, grabY, peel.get())

      const params: FoldParams = {
        width,
        height,
        originX,
        originY,
        cornerX: corner.x,
        cornerY: corner.y,
        grabY,
        curlRadius: spec.curlRadius,
        progress: p,
        focal: Math.max(1200, width * 2 * spec.perspective),
        sheen: spec.sheen,
        shade: spec.shade,
        castShadow: spec.castShadow,
      }

      renderer.draw(params, { x0: 0, y0: 0, x1: canvasWidth, y1: canvasHeight })
    }

    frame = requestAnimationFrame(render)
    return () => cancelAnimationFrame(frame)
  }, [progress, peel, grab, width, height, originX, originY, canvasWidth, canvasHeight, spec])

  return (
    <div
      ref={hostRef}
      aria-hidden
      style={{
        position: 'absolute',
        top: -padY,
        left: left - width - padX,
        width: canvasWidth,
        height: canvasHeight,
        pointerEvents: 'none',
        zIndex: 20,
      }}
    />
  )
}
