import { memo } from 'react'
import { usePageHighlights } from '@/hooks/useHighlights'
import { HIGHLIGHT_VARS, rectStyle } from '@/lib/highlights/anchor'

/**
 * Draws the saved highlights for one page.
 *
 * Subscribes to the database itself rather than taking highlights as a prop,
 * so `PageSurface` keeps primitive-only props and its memo — which the page
 * turn depends on — stays intact.
 *
 * Sits between the canvas and the text layer: over the picture, under the
 * selectable spans, so highlighted text can still be selected and re-marked.
 */
export const HighlightLayer = memo(function HighlightLayer({
  bookId,
  pageNumber,
}: {
  bookId: string
  pageNumber: number
}) {
  const highlights = usePageHighlights(bookId, pageNumber)
  if (!highlights?.length) return null

  return (
    <div aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      {highlights.map((h) =>
        h.position.rects.map((rect, i) => (
          <span
            key={`${h.id}-${i}`}
            // The blend mode and the stroke both live in CSS now. They used to
            // be inline, which quietly disabled the dark-paper rule that turns
            // the wash luminous — an inline `mix-blend-mode` outranks any
            // stylesheet, so on dark paper the marks had been rendering
            // subtractive and grubby with the override sitting there unused.
            className="folio-mark"
            style={{
              position: 'absolute',
              ...rectStyle(rect),
              background: HIGHLIGHT_VARS[h.color],
              borderRadius: '1.5px',
              // Each line of a multi-line passage starts a beat after the one
              // above, so the mark is drawn the way a hand would draw it.
              ['--mark-delay' as string]: `${i * 45}ms`,
            }}
          />
        )),
      )}
    </div>
  )
})
