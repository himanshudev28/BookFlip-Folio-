import { memo } from 'react'
import { usePageSearchHits } from '@/hooks/useBookSearch'
import { rectStyle } from '@/lib/highlights/anchor'

/**
 * Draws the search hits on one page.
 *
 * Reads them from context rather than taking them as a prop, so `PageSurface`
 * keeps its primitive-only props and its memo — the memo a page turn depends
 * on. See `SearchHitsContext`.
 *
 * Sits with the saved highlights, between the picture and the selectable text,
 * so a hit can still be selected and marked with the highlighter.
 *
 * The hit the reader is actually on is drawn differently from the rest, and
 * that distinction is the whole point of the layer: on a page with nine
 * matches, "which one did I just jump to" is the only question being asked.
 */
export const SearchHitLayer = memo(function SearchHitLayer({ pageNumber }: { pageNumber: number }) {
  const { hits, activeIndex } = usePageSearchHits(pageNumber)
  if (hits.length === 0) return null

  return (
    <div aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      {hits.map((hit, i) =>
        hit.rects.map((rect, r) => {
          const active = i === activeIndex
          return (
            <span
              key={`${hit.index}-${r}`}
              style={{
                position: 'absolute',
                ...rectStyle(rect),
                background: active ? 'rgba(214, 138, 46, 0.55)' : 'rgba(120, 160, 205, 0.34)',
                outline: active ? '1.5px solid rgba(184, 108, 22, 0.85)' : 'none',
                borderRadius: '1.5px',
                // Multiply, like a marker: the words underneath are what the
                // reader came to read, and a flat fill over them defeats the
                // purpose of finding them.
                mixBlendMode: 'multiply',
              }}
            />
          )
        }),
      )}
    </div>
  )
})
