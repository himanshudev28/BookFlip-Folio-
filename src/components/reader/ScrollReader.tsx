import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { PageSurface } from './PageSurface'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { columnHeight, pageAtCentre, pageOffset, visibleRange } from '@/lib/scrollLayout'
import type { PdfDocument } from '@/lib/pdf/PdfDocument'
import type { ReaderGeometry } from '@/hooks/useReader'
import type { ActiveTool } from './AnnotationLayer'
import type { InkColor } from '@/types'

interface ScrollReaderProps {
  doc: PdfDocument
  geometry: ReaderGeometry
  page: number
  pageCount: number
  onPageChange: (page: number) => void
  bookId?: string
  tool?: ActiveTool
  inkColor?: InkColor
  inkWidth?: number
}

/** Space between sheets. Enough to read as separate pieces of paper. */
const GAP = 18

/**
 * Pages kept mounted beyond the ones on screen.
 *
 * One screenful either way. Enough that a flick never lands on emptiness, few
 * enough that a 900-page book is never more than a handful of live text layers
 * — which is the cost that actually matters, since each one is hundreds of
 * absolutely positioned spans.
 */
const OVERSCAN = 1

/**
 * The book as a continuous column.
 *
 * Not a third page layout so much as the decision to stop pretending a PDF is
 * a book: reference material is read by scanning, and a page turn between every
 * screenful of a manual is an obstacle. Everything else about the reader is
 * unchanged — the same `PageSurface`, so highlights, ink, text selection and
 * search hits work here exactly as they do on a spread.
 *
 * ## Virtualised
 *
 * Pages are absolutely positioned at a known offset in a container of known
 * total height, and only those near the viewport are mounted. This is what
 * makes the mode viable at all: mounting nine hundred canvases and their text
 * layers is not a slow reader, it is a dead tab.
 *
 * It relies on every page sharing one height, which is the same assumption the
 * spread makes — a PDF may vary its page box, and neither view models that.
 *
 * ## Which page am I on
 *
 * Scrolling reports a page outward; a page arriving from outside (a search
 * result, the page field, resuming where you left off) scrolls this view to it.
 * Those are the same value moving in opposite directions, so each side records
 * what it last saw and ignores its own echo. Without that the view fights the
 * reader: a scroll reports page 12, page 12 arrives back as a request, and the
 * view scrolls to the top of a page the reader had deliberately scrolled past.
 */
export function ScrollReader({
  doc,
  geometry,
  page,
  pageCount,
  onPageChange,
  bookId,
  tool = null,
  inkColor = 'ink',
  inkWidth = 0.0038,
}: ScrollReaderProps) {
  const reduced = useReducedMotion()
  const scrollRef = useRef<HTMLDivElement>(null)
  const [range, setRange] = useState({ first: 1, last: 0 })

  const { pageWidth, pageHeight, scale } = geometry
  const step = pageHeight + GAP
  const totalHeight = columnHeight(pageCount, pageHeight, GAP)

  /** The last page this view told the outside about, and the last it was told. */
  const echo = useRef(page)

  const offsetOf = useCallback((n: number) => pageOffset(n, step), [step])

  const measure = useCallback(() => {
    const node = scrollRef.current
    if (!node || step <= 0) return

    const { scrollTop, clientHeight } = node

    const next = visibleRange(scrollTop, clientHeight, step, pageCount, OVERSCAN)
    setRange((current) =>
      current.first === next.first && current.last === next.last ? current : next,
    )

    const current = pageAtCentre(scrollTop, clientHeight, step, pageCount)
    if (current !== echo.current) {
      echo.current = current
      onPageChange(current)
    }
  }, [step, pageCount, onPageChange])

  // Scroll events land far more often than frames do; measuring on each one is
  // work thrown away before it can be painted.
  useEffect(() => {
    const node = scrollRef.current
    if (!node) return

    let frame = 0
    const onScroll = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        measure()
      })
    }

    node.addEventListener('scroll', onScroll, { passive: true })
    const observer = new ResizeObserver(() => measure())
    observer.observe(node)
    measure()

    return () => {
      if (frame) cancelAnimationFrame(frame)
      node.removeEventListener('scroll', onScroll)
      observer.disconnect()
    }
  }, [measure])

  // A page arriving from outside: a search result, the page field, or resuming
  // where the book was left. Animated rather than jumped, because here the
  // reader can see where they were and a smooth travel keeps that context —
  // the one exception being reduce-motion, where it is a jump.
  useEffect(() => {
    if (page === echo.current) return
    echo.current = page
    scrollRef.current?.scrollTo({ top: offsetOf(page), behavior: reduced ? 'auto' : 'smooth' })
  }, [page, offsetOf, reduced])

  // Zoom and resize change every offset in the column. Without this the reader
  // is left wherever that page's old offset happens to land now, which on a
  // long book is hundreds of pages away.
  useLayoutEffect(() => {
    scrollRef.current?.scrollTo({ top: offsetOf(echo.current), behavior: 'auto' })
    measure()
  }, [pageHeight, offsetOf, measure])

  const surfaceProps = { doc, scale, cssWidth: pageWidth, cssHeight: pageHeight, bookId, tool, inkColor, inkWidth }

  const mounted: number[] = []
  for (let n = range.first; n <= range.last; n++) mounted.push(n)

  return (
    <div
      ref={scrollRef}
      data-scroll-reader
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
      style={{
        // The pen draws with a pointer drag; the browser must not read that as
        // a pan. Everything else keeps normal scrolling.
        touchAction: tool !== null ? 'none' : 'pan-y',
      }}
    >
      <div style={{ position: 'relative', height: totalHeight, width: pageWidth, margin: '0 auto' }}>
        {mounted.map((n) => (
          <div
            key={n}
            style={{
              position: 'absolute',
              top: offsetOf(n),
              left: 0,
              width: pageWidth,
              height: pageHeight,
              background: 'var(--paper)',
              borderRadius: 3,
              boxShadow: '0 2px 5px rgb(var(--shadow-color) / 0.16), 0 12px 30px rgb(var(--shadow-color) / 0.16)',
            }}
          >
            <PageSurface {...surfaceProps} pageNumber={n} priority={n === page ? 10 : 4} />
          </div>
        ))}
      </div>
    </div>
  )
}
