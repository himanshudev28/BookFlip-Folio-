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
            style={{
              position: 'absolute',
              ...rectStyle(rect),
              background: HIGHLIGHT_VARS[h.color],
              borderRadius: '1.5px',
              // Multiply keeps the ink underneath readable, the way a real
              // marker sits under the print rather than over it.
              mixBlendMode: 'multiply',
              // Drawn from the left, like a stroke of a pen.
              animation: 'folio-mark 260ms var(--ease-paper) both',
              animationDelay: `${i * 45}ms`,
            }}
          />
        )),
      )}
    </div>
  )
})
