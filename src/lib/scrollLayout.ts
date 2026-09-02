/**
 * The arithmetic behind the scrolling reader.
 *
 * Separated from the component because it is the part that can be wrong
 * silently: an off-by-one here does not throw, it renders a blank strip where
 * a page should be, or reports the wrong page number into the reader's saved
 * position — a bug you only notice on returning to the book much later.
 *
 * Pages are 1-based, laid out top to bottom at a fixed pitch: page n starts at
 * `(n - 1) * step`, where step is the page height plus the gap between sheets.
 */

export interface ScrollWindow {
  first: number
  last: number
}

/** Top of page `n` in the column, in pixels. */
export function pageOffset(n: number, step: number): number {
  return (n - 1) * step
}

/** Height of the whole column: every page and every gap but the last. */
export function columnHeight(pageCount: number, pageHeight: number, gap: number): number {
  if (pageCount <= 0) return 0
  return pageCount * (pageHeight + gap) - gap
}

/**
 * Which pages must be mounted for a given scroll position.
 *
 * Inclusive on both ends and clamped to the book, with `overscan` pages either
 * side so a flick never lands on emptiness.
 */
export function visibleRange(
  scrollTop: number,
  viewportHeight: number,
  step: number,
  pageCount: number,
  overscan: number,
): ScrollWindow {
  if (pageCount <= 0 || step <= 0) return { first: 1, last: 0 }

  const top = Math.max(0, scrollTop)
  const first = Math.floor(top / step) + 1 - overscan
  // `ceil` of the bottom edge, so a page showing a single row of pixels at the
  // bottom of the viewport is still mounted rather than being a blank strip.
  const last = Math.ceil((top + Math.max(0, viewportHeight)) / step) + overscan

  return {
    first: Math.max(1, Math.min(first, pageCount)),
    last: Math.min(pageCount, Math.max(last, 1)),
  }
}

/**
 * The page the reader is actually on.
 *
 * Measured at the middle of the viewport, not its top edge. The top edge
 * advances the count the moment a page's last line scrolls away, which is a
 * page too early every time and quietly writes the wrong resume position.
 */
export function pageAtCentre(
  scrollTop: number,
  viewportHeight: number,
  step: number,
  pageCount: number,
): number {
  if (pageCount <= 0) return 1
  if (step <= 0) return 1
  const middle = Math.max(0, scrollTop) + Math.max(0, viewportHeight) / 2
  return Math.min(pageCount, Math.max(1, Math.floor(middle / step) + 1))
}

/**
 * Where on the page the reader actually is.
 *
 * A page number is not a reading position in this view. At fit-width on a
 * phone a single page is several screens tall, so "you were on page 214" can
 * put someone back at the top of a page they had almost finished. This is the
 * remainder: how far past the top of `page` the viewport sits, as a fraction of
 * one page's pitch.
 *
 * Signed, and measured against the *reported* page rather than the page the
 * scroll position falls inside, because the two disagree by design —
 * `pageAtCentre` reports from the middle of the viewport, so the top edge is
 * usually still on the page before. Pairing this with `scrollTopFor` keeps the
 * round trip exact whichever page was reported.
 */
export function offsetWithinPage(scrollTop: number, page: number, step: number): number {
  if (step <= 0) return 0
  const raw = (scrollTop - pageOffset(page, step)) / step
  // Clamped to a page either way. Anything beyond that is not an offset, it is
  // a different page, and storing it would scroll the reader somewhere absurd
  // if the geometry changed between sessions.
  return Math.max(-1, Math.min(1, raw))
}

/** The inverse of `offsetWithinPage`: the scroll position that restores it. */
export function scrollTopFor(page: number, offset: number, step: number): number {
  return Math.max(0, pageOffset(page, step) + offset * step)
}
