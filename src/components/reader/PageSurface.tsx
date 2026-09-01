import { memo, useEffect, useRef } from 'react'
import type { PdfDocument } from '@/lib/pdf/PdfDocument'
import { RenderCancelled } from '@/lib/pdf/PdfDocument'
import { buildTextLayer, TEXT_LAYER_CLASS } from '@/lib/pdf/textLayer'
import { HighlightLayer } from './HighlightLayer'
import { SearchHitLayer } from './SearchHitLayer'
import { AnnotationLayer, type ActiveTool } from './AnnotationLayer'
import type { InkColor } from '@/types'

interface PageSurfaceProps {
  doc: PdfDocument
  pageNumber: number
  scale: number
  cssWidth: number
  cssHeight: number
  /** Selection is disabled while a leaf is mid-turn. */
  inert?: boolean
  priority?: number
  className?: string
  /** Primitive so the memo below still holds; the layer subscribes on its own. */
  bookId?: string
  tool?: ActiveTool
  inkColor?: InkColor
  inkWidth?: number
}

/**
 * One page of the book: the rendered bitmap, plus the selectable text over it.
 *
 * This component is the boundary the whole reader architecture rests on. React
 * is told a page *number*; the canvas is adopted into the DOM imperatively and
 * is never a React child. Consequently:
 *
 *   - `memo` here is not an optimisation, it is load-bearing. A page turn
 *     animates transforms on ancestors and must not re-render this subtree.
 *   - Bitmaps never enter React state, so a 300-page book costs the same in
 *     reconciliation as a 3-page one.
 *
 * If a canvas ever appears as JSX inside this file, that contract is broken.
 */
export const PageSurface = memo(function PageSurface({
  doc,
  pageNumber,
  scale,
  cssWidth,
  cssHeight,
  inert = false,
  priority = 0,
  className,
  bookId,
  tool = null,
  inkColor = 'ink',
  inkWidth = 0.0038,
}: PageSurfaceProps) {
  const canvasHost = useRef<HTMLDivElement>(null)
  const textHost = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let stale = false

    // A page already in the cache is adopted synchronously, so a turn onto a
    // prefetched page shows no blank frame at all.
    const cached = doc.peek(pageNumber, scale)
    if (cached && canvasHost.current) {
      canvasHost.current.replaceChildren(cached.canvas)
    }

    void doc
      .requestPage(pageNumber, scale, priority)
      .then(async (rendered) => {
        if (stale || !canvasHost.current) return
        if (canvasHost.current.firstChild !== rendered.canvas) {
          canvasHost.current.replaceChildren(rendered.canvas)
        }

        const boxes = await doc.getTextBoxes(pageNumber)
        if (stale || !textHost.current) return
        buildTextLayer(textHost.current, boxes, scale)
      })
      .catch((err) => {
        if (!(err instanceof RenderCancelled)) console.error('page render failed', pageNumber, err)
      })

    return () => {
      stale = true
      // The canvas belongs to the document's cache, not to us — detach it
      // without destroying it, so it can be reused on the way back.
      canvasHost.current?.replaceChildren()
    }
  }, [doc, pageNumber, scale, priority])

  return (
    <div
      className={className}
      data-page-number={pageNumber}
      style={{ position: 'relative', width: cssWidth, height: cssHeight, overflow: 'hidden' }}
    >
      <div ref={canvasHost} style={{ position: 'absolute', inset: 0, lineHeight: 0 }} />
      {bookId && <HighlightLayer bookId={bookId} pageNumber={pageNumber} />}
      {/* Takes no props but the page number: it reads the current search from
          context, so this component's memo — which the page turn depends on —
          is never invalidated by a keystroke in the search box. */}
      <SearchHitLayer pageNumber={pageNumber} />
      <div ref={textHost} className={TEXT_LAYER_CLASS} data-inert={inert || tool !== null || undefined} />
      {bookId && (
        <AnnotationLayer
          bookId={bookId}
          pageNumber={pageNumber}
          tool={tool}
          color={inkColor}
          width={inkWidth}
          cssWidth={cssWidth}
          cssHeight={cssHeight}
        />
      )}
    </div>
  )
})
