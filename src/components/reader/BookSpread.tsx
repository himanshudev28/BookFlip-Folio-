import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { animate, useMotionValue } from 'motion/react'
import { PageSurface } from './PageSurface'
import { Leaf } from './Leaf'
import { GlLeaf } from './GlLeaf'
import { BookmarkRibbon } from './BookmarkRibbon'
import { spreadPages } from '@/hooks/useReader'
import { blockDepth, blockSplit } from '@/lib/covers'
import type { PdfDocument } from '@/lib/pdf/PdfDocument'
import type { ReaderGeometry } from '@/hooks/useReader'
import type { AnimationMode, FlipStyle, InkColor } from '@/types'
import { resolveFlipSpec, stripsFallback, type FlipSpec } from '@/lib/flip'
import type { ActiveTool } from './AnnotationLayer'
import { playPageTurn } from '@/lib/sound'

interface BookSpreadProps {
  doc: PdfDocument
  geometry: ReaderGeometry
  page: number
  pageCount: number
  isDouble: boolean
  animationMode: AnimationMode
  /** Which of the page-turn styles to play. */
  flipStyle: FlipStyle
  reducedMotion: boolean
  /** 0 silences the page-turn sound. */
  soundVolume: number
  /** Hangs the ribbon out of the book. */
  bookmarked?: boolean
  onTurn: (direction: 1 | -1) => void
  onEdgeTap?: (direction: 1 | -1) => void
  /** Lets each page draw its own saved highlights. */
  bookId?: string
  tool?: ActiveTool
  inkColor?: InkColor
  inkWidth?: number
}

type Turn = { direction: 1 | -1 } | null

/** Past this fraction of a swing, releasing completes the turn instead of snapping back. */
const COMMIT_THRESHOLD = 0.32
/** A flick faster than this commits regardless of how far it got. */
const FLICK_VELOCITY = 380
/**
 * Fraction of a page, measured in from its outer edge, that always belongs to
 * the turn gesture. A real book is turned by taking hold of the outer edge,
 * and on a dense page nearly every other pixel is covered by text that the
 * reader may want to select instead.
 */
const GRAB_ZONE = 0.16
/**
 * How far a vertical drag tilts the fold, as a fraction of page height per
 * page height dragged. One-to-one: the corner should go where the finger goes,
 * and anything else is a lie the hand notices immediately.
 */
const PEEL_GAIN = 1

/**
 * The open book.
 *
 * Two static pages plus, during a turn, one animated sheet on top of them.
 * The static pages are `PageSurface`s that never re-render while a turn runs;
 * the sheet is pure transform work. That separation is the reason a turn stays
 * on the compositor no matter how large the PDF is.
 */
export function BookSpread({
  doc,
  geometry,
  page,
  pageCount,
  isDouble,
  animationMode,
  flipStyle,
  reducedMotion,
  soundVolume,
  bookmarked = false,
  onTurn,
  onEdgeTap,
  bookId,
  tool = null,
  inkColor = 'ink',
  inkWidth = 0.0038,
}: BookSpreadProps) {
  const { pageWidth, pageHeight, scale } = geometry
  const [turn, setTurn] = useState<Turn>(null)
  const progress = useMotionValue(0)
  /** Vertical component of the drag, in page heights. This is the corner peel. */
  const peel = useMotionValue(0)
  /** Where along the fore edge the sheet is held, 0 = top, 1 = bottom. */
  const [grab, setGrab] = useState(0.5)
  /**
   * Set once if this device turns out not to be able to draw the GPU sheet.
   * State rather than a ref because it has to move the renderer, and it is
   * one-way: a device that could not build a WebGL context this turn will not
   * have grown one by the next.
   */
  const [glFailed, setGlFailed] = useState(false)
  const dragging = useRef(false)
  const dragStart = useRef({ x: 0, y: 0, t: 0, from: 0 })
  /** Direction of the gesture in progress, held separately from `turn` so it
      survives the unanimated path where no sheet is ever mounted. */
  const pendingDirection = useRef<1 | -1 | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  const animated = animationMode !== 'off' && !reducedMotion
  // The style, already reconciled with the reader's motion preferences: the
  // sheet renderer is handed numbers, never a mode to interpret.
  const chosen = useMemo(
    () => resolveFlipSpec(flipStyle, animationMode, reducedMotion),
    [flipStyle, animationMode, reducedMotion],
  )
  // The style as this device can actually play it.
  const spec = useMemo(() => (glFailed ? stripsFallback(chosen) : chosen), [chosen, glFailed])
  const useGl = spec.renderer === 'gl'
  const onGlUnsupported = useCallback(() => setGlFailed(true), [])

  const spread = Math.floor(page / 2)
  const current = isDouble ? spreadPages(spread, pageCount) : { left: null, right: page }

  // Which pages sit where during a turn. A forward turn lifts the right-hand
  // sheet to reveal the spread after it; a backward turn lifts the sheet that
  // is currently lying on the left.
  const forward = isDouble ? spreadPages(spread + 1, pageCount) : { left: null, right: page + 1 }
  const backward = isDouble ? spreadPages(spread - 1, pageCount) : { left: null, right: page - 1 }

  let leftPage = current.left
  let rightPage = current.right
  let leafFront: number | null = null
  let leafBack: number | null = null

  if (turn?.direction === 1) {
    leafFront = isDouble ? current.right : page
    leafBack = isDouble ? forward.left : page + 1
    rightPage = forward.right // revealed underneath as the sheet swings away
  } else if (turn?.direction === -1) {
    leafFront = isDouble ? backward.right : page - 1
    leafBack = isDouble ? current.left : page
    leftPage = backward.left // revealed underneath as the sheet lifts off
  }

  const bookWidth = isDouble ? pageWidth * 2 : pageWidth

  // The block of leaves either side of the opening (spec §35). Not decoration:
  // it is the only thing on screen that says how far through a book you are
  // without being read, and it is what makes a 40-page pamphlet and an
  // 800-page reference look like different objects when they are open.
  const block = useMemo(() => blockSplit(page, pageCount, blockDepth(pageCount)), [page, pageCount])
  const spineX = isDouble ? pageWidth : 0

  const canGo = useCallback(
    (direction: 1 | -1) => {
      if (!isDouble) return direction === 1 ? page < pageCount : page > 1
      return direction === 1 ? spread < Math.floor(pageCount / 2) : spread > 0
    },
    [isDouble, page, pageCount, spread],
  )

  const finish = useCallback(
    (direction: 1 | -1, commit: boolean) => {
      if (commit) onTurn(direction)
      setTurn(null)
      progress.set(0)
    },
    [onTurn, progress],
  )

  const settle = useCallback(
    (direction: 1 | -1, commit: boolean, velocity = 0) => {
      const target = direction === 1 ? (commit ? 1 : 0) : commit ? 0 : 1
      // The fold straightens as the sheet lands. Without this a page peeled
      // from a corner would settle still creased across the diagonal.
      animate(peel, 0, { type: 'spring', ...spec.spring })
      animate(progress, target, {
        type: 'spring',
        ...spec.spring,
        velocity,
        // The sheet is torn down only once it has physically landed, so the
        // static pages never appear before the animation has finished.
        onComplete: () => finish(direction, commit),
      })
    },
    [progress, peel, finish, spec],
  )

  const startTurn = useCallback(
    (direction: 1 | -1) => {
      if (turn || !canGo(direction)) return
      if (!animated) {
        playPageTurn(0.7, soundVolume)
        onTurn(direction)
        return
      }
      playPageTurn(0.85, soundVolume)
      // Nobody took hold of a corner, so the sheet turns about the middle of
      // its fore edge and the fold stays square to the spine.
      setGrab(0.5)
      peel.set(0)
      progress.set(direction === 1 ? 0 : 1)
      setTurn({ direction })
      // Give the sheet one frame to mount with its strips before it moves,
      // otherwise the first frame of the swing is a blank leaf.
      requestAnimationFrame(() => settle(direction, true))
    },
    [turn, canGo, animated, onTurn, progress, peel, settle, soundVolume],
  )

  // Exposed to the parent through the ref-less pattern: parents call step(),
  // which flows back in as a page change. Keyboard/button turns come through
  // here so they animate identically to a drag.
  useEffect(() => {
    const node = containerRef.current
    if (!node) return
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<1 | -1>).detail
      startTurn(detail)
    }
    node.addEventListener('folio:turn', handler)
    return () => node.removeEventListener('folio:turn', handler)
  }, [startTurn])

  // ---- Drag from the page ------------------------------------------------
  function onPointerDown(e: React.PointerEvent) {
    // Note what is deliberately NOT checked here: `animated`. Turning off the
    // animation must not turn off the ability to turn a page. Conflating the
    // two left tap and drag completely dead whenever the reader chose
    // "Page turn: Off" — or simply had reduce-motion enabled in their OS —
    // which on a touch device is total navigation failure.
    if (turn) return
    // A pen in hand means the gesture is a stroke, not a page turn.
    if (tool !== null) return
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return

    const localX = e.clientX - rect.left
    const fraction = localX / rect.width
    const direction: 1 | -1 = isDouble ? (fraction > 0.5 ? 1 : -1) : fraction > 0.4 ? 1 : -1
    if (!canGo(direction)) return

    // The outer edge of each page is reserved for turning, the way the fore
    // edge of a real book is. Everywhere else, text wins: starting on a word
    // means the reader is selecting, not turning.
    const inGrabZone = isDouble
      ? fraction > 1 - GRAB_ZONE / 2 || fraction < GRAB_ZONE / 2
      : fraction > 1 - GRAB_ZONE || fraction < GRAB_ZONE

    if (!inGrabZone) {
      const target = e.target as HTMLElement
      if (target.tagName === 'SPAN' && target.closest('.folio-text-layer')) return
      if (!window.getSelection()?.isCollapsed) return
    }

    dragging.current = true
    dragStart.current = {
      x: e.clientX,
      y: e.clientY,
      t: performance.now(),
      from: direction === 1 ? 0 : 1,
    }
    pendingDirection.current = direction
    // Where the sheet was taken hold of. The fold pivots on the point of the
    // spine level with it, so grabbing a corner peels that corner and grabbing
    // the middle turns the whole sheet — the same as a real book, and the only
    // input the premium renderer needs to tell those apart.
    setGrab(Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)))
    peel.set(0)
    // With animation off there is no sheet to drag — the gesture is still
    // tracked so the release can decide, but nothing is mounted or moved.
    if (animated) {
      progress.set(direction === 1 ? 0 : 1)
      setTurn({ direction })
    }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!dragging.current || !turn) return // no sheet to drag when animation is off
    const dx = e.clientX - dragStart.current.x
    // A full swing corresponds to dragging one page-width across the spine.
    const delta = -dx / pageWidth
    const next = Math.min(1, Math.max(0, dragStart.current.from + delta))
    progress.set(next)

    // Vertical travel tilts the fold. Only the GPU sheet can render a fold that
    // is not parallel to the spine, so for every other style this is dropped
    // rather than being approximated into something misleading.
    if (useGl) {
      const dy = (e.clientY - dragStart.current.y) / pageHeight
      peel.set(Math.min(0.55, Math.max(-0.55, dy * PEEL_GAIN)))
    }
  }

  function onPointerUp(e: React.PointerEvent) {
    if (!dragging.current) return
    dragging.current = false
    const direction = pendingDirection.current
    if (!direction) return
    pendingDirection.current = null

    const dx = e.clientX - dragStart.current.x
    const dt = Math.max(1, performance.now() - dragStart.current.t)
    const velocity = (Math.abs(dx) / dt) * 1000

    const isTap = Math.abs(dx) < 6 && dt < 400

    // Unanimated: no sheet was ever mounted, so a tap or a decisive swipe
    // simply commits the page change outright.
    if (!animated || !turn) {
      if (isTap || Math.abs(dx) > pageWidth * COMMIT_THRESHOLD || velocity > FLICK_VELOCITY) {
        playPageTurn(0.7, soundVolume)
        onEdgeTap?.(direction)
      }
      return
    }

    // A tap, not a drag: treat the edges as next/previous.
    if (isTap) {
      setTurn(null)
      progress.set(0)
      peel.set(0)
      playPageTurn(0.7, soundVolume)
      onEdgeTap?.(direction)
      return
    }

    const travelled = Math.abs(progress.get() - dragStart.current.from)
    const commit = travelled > COMMIT_THRESHOLD || velocity > FLICK_VELOCITY
    // A hurried flick sounds sharper than a slow, deliberate drag.
    if (commit) playPageTurn(Math.min(1, 0.45 + velocity / 1600), soundVolume)
    settle(direction, commit, velocity / pageWidth)
  }

  const surfaceProps = {
    doc,
    scale,
    cssWidth: pageWidth,
    cssHeight: pageHeight,
    inert: turn !== null,
    bookId,
    tool,
    inkColor,
    inkWidth,
  }

  return (
    <div
      ref={containerRef}
      data-book
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      style={{
        position: 'relative',
        width: bookWidth,
        height: pageHeight,
        // A curling paperback wants a close camera; a rigid board or a flat
        // glide wants a distant one, or the geometry reads as distortion.
        perspective: Math.max(1200, bookWidth * spec.perspective),
        // The premium sheet peels on the vertical axis, so it cannot leave that
        // axis to the browser. Nothing scrolls underneath the book — the reader
        // stage is a fixed-height, overflow-hidden grid — so there is nothing to
        // give up. Every other style keeps the browser's vertical panning.
        touchAction: useGl ? 'none' : 'pan-y',
      }}
    >
      {/* Ambient shadow the book rests in. */}
      <div
        aria-hidden
        style={{
          position: 'absolute',
          left: '2%',
          right: '2%',
          bottom: -18,
          height: 34,
          background: 'radial-gradient(60% 100% at 50% 0%, rgb(var(--shadow-color) / 0.34), transparent 72%)',
          filter: 'blur(9px)',
        }}
      />

      {/* The leaves either side of the opening. Behind the pages and pushed
          outward, so most of each block is tucked under the board and only its
          fore edge shows — which is how you actually see the block of a book
          you are holding open. */}
      <PageBlock side="left" depth={block.left} settle={animated} />
      <PageBlock side="right" depth={block.right} settle={animated} />

      <div style={{ position: 'absolute', inset: 0, display: 'flex', transformStyle: 'preserve-3d' }}>
        {isDouble && (
          <PageLeaf side="left" width={pageWidth} height={pageHeight}>
            {leftPage !== null && <PageSurface {...surfaceProps} pageNumber={leftPage} priority={10} />}
          </PageLeaf>
        )}
        <PageLeaf side={isDouble ? 'right' : 'single'} width={pageWidth} height={pageHeight}>
          {rightPage !== null && <PageSurface {...surfaceProps} pageNumber={rightPage} priority={10} />}
        </PageLeaf>
      </div>

      {/* The ribbon lives inside the book, not over it. `perspective` on the
          container above makes this a stacking context, so a ribbon rendered
          outside it would paint in front of a turning sheet — a page would pass
          behind the ribbon marking it, which is backwards. In here it sits
          above the static pages and below the sheet, where it belongs. */}
      <BookmarkRibbon show={bookmarked} pageWidth={pageWidth} pageHeight={pageHeight} />

      {/* Gutter: the shadow paper falls into where it meets the binding. */}
      {isDouble && (
        <div
          aria-hidden
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: pageWidth - 26,
            width: 52,
            pointerEvents: 'none',
            zIndex: 15,
            background:
              'linear-gradient(to right, rgb(var(--shadow-color) / 0) 0%, rgb(var(--shadow-color) / 0.16) 38%, rgb(var(--shadow-color) / 0.26) 50%, rgb(var(--shadow-color) / 0.16) 62%, rgb(var(--shadow-color) / 0) 100%)',
          }}
        />
      )}

      {turn && (
        <TurnedSheet
          doc={doc}
          scale={scale}
          front={leafFront}
          back={leafBack}
          width={pageWidth}
          height={pageHeight}
          left={spineX}
          progress={progress}
          peel={peel}
          grab={grab}
          spec={spec}
          hasFacingPage={isDouble}
          onGlUnsupported={onGlUnsupported}
        />
      )}
    </div>
  )
}

/**
 * The stack of leaves on one side of the opening (spec §35).
 *
 * Two things make this read as paper rather than as a grey bar. The stripes
 * are one device pixel apart, so it is *leaves* and not a gradient; and the
 * shading is darkest where the block meets the page, so the block reads as
 * tucked under the board rather than glued to the side of it.
 *
 * It changes width only when the page changes, so the transition is CSS. There
 * is nothing here for the compositor to do during a turn, which is the point —
 * the turning sheet has the whole frame budget.
 */
function PageBlock({ side, depth, settle }: { side: 'left' | 'right'; depth: number; settle: boolean }) {
  // A block of a fraction of a pixel is not a thin book, it is an artefact.
  if (depth < 0.5) return null

  const outward = Math.round(depth * 0.62)

  return (
    <div
      aria-hidden
      style={{
        position: 'absolute',
        // Slightly shorter than the page: a book's leaves sit inside its
        // boards, and a block running the exact height of the page reads as a
        // border drawn on the page instead.
        top: '1.5%',
        bottom: '1.5%',
        [side]: 0,
        width: depth,
        transform: `translateX(${side === 'left' ? -outward : outward}px)`,
        borderRadius: side === 'left' ? '2px 0 0 2px' : '0 2px 2px 0',
        // Layered over `--paper-edge`, so the block follows the reader's chosen
        // paper stock — warm stock gets warm leaves, dark stock dark ones —
        // with both a light and a dark line so the leaves stay legible on any
        // of the three.
        background: [
          'repeating-linear-gradient(to right,',
          'rgb(255 255 255 / 0.10) 0px, rgb(255 255 255 / 0.10) 1px,',
          'rgb(0 0 0 / 0.20) 1px, rgb(0 0 0 / 0.20) 2px)',
          ', var(--paper-edge)',
        ].join(' '),
        boxShadow:
          side === 'left'
            ? 'inset -3px 0 4px rgb(0 0 0 / 0.26), inset 2px 0 3px rgb(0 0 0 / 0.16)'
            : 'inset 3px 0 4px rgb(0 0 0 / 0.26), inset -2px 0 3px rgb(0 0 0 / 0.16)',
        // The compression the brief asks for: the block thickens and thins as
        // pages move across, over roughly the length of a turn, so it settles
        // rather than snapping to its new size the instant the page commits.
        transition: settle
          ? 'width 480ms var(--ease-paper), transform 480ms var(--ease-paper)'
          : 'none',
        pointerEvents: 'none',
      }}
    />
  )
}

/** One half of the open book: paper stock, page-block edge, and its own shadow. */
function PageLeaf({
  side,
  width,
  height,
  children,
}: {
  side: 'left' | 'right' | 'single'
  width: number
  height: number
  children: React.ReactNode
}) {
  return (
    <div
      style={{
        position: 'relative',
        width,
        height,
        background: 'var(--paper)',
        overflow: 'hidden',
        borderRadius:
          side === 'left' ? '3px 0 0 3px' : side === 'right' ? '0 3px 3px 0' : '3px',
        boxShadow: '0 2px 5px rgb(var(--shadow-color) / 0.16), 0 14px 34px rgb(var(--shadow-color) / 0.2)',
      }}
    >
      {children}
      {/* The outer edge, where the block of pages is visible. */}
      {side !== 'single' && (
        <div
          aria-hidden
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            [side === 'left' ? 'left' : 'right']: 0,
            width: 7,
            pointerEvents: 'none',
            background:
              side === 'left'
                ? 'linear-gradient(to right, rgb(var(--shadow-color) / 0.15), transparent)'
                : 'linear-gradient(to left, rgb(var(--shadow-color) / 0.15), transparent)',
          }}
        />
      )}
    </div>
  )
}

/**
 * Bridges the page numbers the reader thinks in to the bitmaps the sheet needs.
 * If a page has not been rasterised yet there is nothing to bend, so the sheet
 * simply renders blank paper for that face rather than stalling the turn.
 */
function TurnedSheet({
  doc,
  scale,
  front,
  back,
  width,
  height,
  left,
  progress,
  peel,
  grab,
  spec,
  hasFacingPage,
  onGlUnsupported,
}: {
  doc: PdfDocument
  scale: number
  front: number | null
  back: number | null
  width: number
  height: number
  left: number
  progress: ReturnType<typeof useMotionValue<number>>
  peel: ReturnType<typeof useMotionValue<number>>
  grab: number
  spec: FlipSpec
  hasFacingPage: boolean
  onGlUnsupported: () => void
}) {
  const frontCanvas = front !== null ? (doc.peek(front, scale)?.canvas ?? null) : null
  const backCanvas = back !== null ? (doc.peek(back, scale)?.canvas ?? null) : null

  if (spec.renderer === 'gl') {
    return (
      <GlLeaf
        frontCanvas={frontCanvas}
        backCanvas={backCanvas}
        width={width}
        height={height}
        left={left}
        progress={progress}
        peel={peel}
        grab={grab}
        spec={spec}
        onUnsupported={onGlUnsupported}
      />
    )
  }

  return (
    <Leaf
      frontCanvas={frontCanvas}
      backCanvas={backCanvas}
      width={width}
      height={height}
      left={left}
      progress={progress}
      spec={spec}
      hasFacingPage={hasFacingPage}
    />
  )
}
