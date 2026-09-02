import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PdfDocument, type PageSize } from '@/lib/pdf/PdfDocument'
import { booksRepo } from '@/lib/db'
import type { Book, PageMode, ZoomMode } from '@/types'

export interface ReaderGeometry {
  scale: number
  pageWidth: number
  pageHeight: number
}

/**
 * Spread model.
 *
 * A physical book is made of sheets, not pages: sheet k carries page 2k-1 on
 * its front and 2k on its back. So an opened book shows an even page on the
 * left and the odd page after it on the right, and page 1 sits alone on the
 * right like a cover. Spread s therefore shows [2s, 2s+1], with spread 0
 * showing [—, 1].
 *
 * Getting this wrong is the classic PDF-reader tell: pages paired 1|2, 3|4,
 * which no printed book has ever done.
 */
export function spreadPages(spread: number, pageCount: number): { left: number | null; right: number | null } {
  const left = spread === 0 ? null : 2 * spread
  const right = 2 * spread + 1
  return {
    left: left !== null && left <= pageCount ? left : null,
    right: right <= pageCount ? right : null,
  }
}

export function spreadForPage(page: number): number {
  return Math.floor(page / 2)
}

export function lastSpread(pageCount: number): number {
  return Math.floor(pageCount / 2)
}

interface UseReaderOptions {
  bookId: string | undefined
  pageMode: PageMode
  zoomMode: ZoomMode
  customZoom: number
  /** Container the book must fit inside, in CSS pixels. */
  viewport: { width: number; height: number }
}

export function useReader({ bookId, pageMode, zoomMode, customZoom, viewport }: UseReaderOptions) {
  const [book, setBook] = useState<Book | null>(null)
  const [doc, setDoc] = useState<PdfDocument | null>(null)
  const [baseSize, setBaseSize] = useState<PageSize | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [ready, setReady] = useState(false)
  /**
   * The place on the page the book was left at, read once when it opens.
   *
   * Held separately from the live offset because it is a different thing: this
   * is what the view should be *restored* to, and it must not change under the
   * view every time the reader scrolls, or the scrolling reader would chase its
   * own tail. See `Book.readingOffset`.
   */
  const [resumeOffset, setResumeOffset] = useState(0)

  // Open the document. Everything here is torn down on unmount — an abandoned
  // PDFDocumentProxy keeps the whole parsed file alive in the worker.
  useEffect(() => {
    if (!bookId) return
    let cancelled = false
    let opened: PdfDocument | null = null
    setReady(false)
    setError(null)

    void (async () => {
      try {
        const record = await booksRepo.get(bookId)
        if (!record) {
          if (!cancelled) setError('That book is no longer in your library.')
          return
        }
        if (cancelled) return
        setBook(record)

        opened = await PdfDocument.open(record.fileBlob)
        if (cancelled) {
          void opened.destroy()
          return
        }
        const size = await opened.getPageSize(1)
        if (cancelled) return

        setDoc(opened)
        setBaseSize(size)
        setPage(Math.min(Math.max(1, record.currentPage), opened.numPages))
        setResumeOffset(record.readingOffset ?? 0)
        setReady(true)
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'This PDF could not be opened.')
      }
    })()

    return () => {
      cancelled = true
      void opened?.destroy()
      setDoc(null)
      setBook(null)
      setBaseSize(null)
      setReady(false)
    }
  }, [bookId])

  const pageCount = doc?.numPages ?? book?.pageCount ?? 0
  const isDouble = pageMode === 'double'
  const isScroll = pageMode === 'scroll'

  /**
   * Fits the book to the viewport.
   *
   * In two-page mode the book is two pages wide, so the width available to
   * each page is half the viewport — forgetting that is what produces a spread
   * that overflows its container at every breakpoint.
   */
  const geometry = useMemo<ReaderGeometry | null>(() => {
    if (!baseSize || viewport.width === 0 || viewport.height === 0) return null

    const perPageWidth = isDouble ? viewport.width / 2 : viewport.width
    const fitWidth = perPageWidth / baseSize.width
    // Scrolling has no page to fit: the column is as tall as the book. Fitting
    // to height there would shrink every page to a postcard and leave most of
    // the width empty, so "fit page" and "fit width" are the same thing.
    const fitPage = isScroll ? fitWidth : Math.min(fitWidth, viewport.height / baseSize.height)

    let scale: number
    if (zoomMode === 'fit-width') scale = fitWidth
    else if (zoomMode === 'custom') scale = fitPage * customZoom
    else scale = fitPage

    // Quantised so that a resize by one pixel does not invalidate the entire
    // bitmap cache — the cache is keyed by scale.
    scale = Math.round(Math.max(0.1, Math.min(4, scale)) * 100) / 100

    return {
      scale,
      pageWidth: Math.floor(baseSize.width * scale),
      pageHeight: Math.floor(baseSize.height * scale),
    }
  }, [baseSize, viewport.width, viewport.height, isDouble, isScroll, zoomMode, customZoom])

  const spread = spreadForPage(page)
  const pages = useMemo(() => spreadPages(spread, pageCount), [spread, pageCount])

  /** Pages that must stay resident: what is shown, plus what a turn will reveal. */
  const activeWindow = useMemo(() => {
    // Scrolling shows parts of several pages at once and moves continuously, so
    // the resident window is wider and reaches further ahead than behind.
    if (isScroll) {
      return [page - 2, page - 1, page, page + 1, page + 2, page + 3].filter((n) => n >= 1 && n <= pageCount)
    }
    if (!isDouble) return [page - 1, page, page + 1].filter((n) => n >= 1 && n <= pageCount)
    const { left, right } = pages
    const window_ = [left, right, (right ?? 0) + 1, (right ?? 0) + 2, (left ?? 0) - 1, (left ?? 0) - 2]
    return [...new Set(window_.filter((n): n is number => n !== null && n >= 1 && n <= pageCount))]
  }, [isDouble, isScroll, page, pages, pageCount])

  useEffect(() => {
    if (!doc || !geometry) return
    doc.pin(activeWindow)
    doc.cancelExcept(new Set(activeWindow))
    doc.prefetch(activeWindow, geometry.scale)
  }, [doc, geometry, activeWindow])

  /* --- remembering the place ------------------------------------------- */

  // Everything the save needs, read at the moment of writing rather than
  // captured when a listener was attached. `pagehide` fires long after that,
  // and a stale page number written at the end of a session is precisely the
  // bug this whole section exists to prevent.
  const pageRef = useRef(page)
  pageRef.current = page
  const offsetRef = useRef(0)
  const stateRef = useRef({ bookId, pageCount, ready })
  stateRef.current = { bookId, pageCount, ready }

  const saveTimer = useRef<number | null>(null)

  const flushProgress = useCallback(() => {
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current)
      saveTimer.current = null
    }
    const { bookId: id, pageCount: count, ready: open } = stateRef.current
    if (!id || !open || count === 0) return
    void booksRepo.saveProgress(id, pageRef.current, count, offsetRef.current)
  }, [])

  // Reading position is written on a trailing debounce. A fast flick through
  // thirty pages should cost one write, not thirty.
  const scheduleSave = useCallback(() => {
    const { bookId: id, pageCount: count, ready: open } = stateRef.current
    if (!id || !open || count === 0) return
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(flushProgress, 700)
  }, [flushProgress])

  /**
   * Reports how far down the current page the reader is. Scroll view only;
   * a spread has no position within a page to lose.
   */
  const setOffset = useCallback(
    (offset: number) => {
      if (Math.abs(offset - offsetRef.current) < 0.005) return
      offsetRef.current = offset
      scheduleSave()
    },
    [scheduleSave],
  )

  useEffect(() => {
    // A page change invalidates the offset that was measured against the old
    // one. The scrolling view reports both together and will set it again on
    // its next frame; the paged views have no offset at all.
    if (!isScroll) offsetRef.current = 0
    scheduleSave()
  }, [page, isScroll, scheduleSave])

  /**
   * Flush when the app goes away.
   *
   * Installed as a PWA there is often no unmount and no unload: the reader
   * swipes the app away, or the OS reclaims it while it is backgrounded, and
   * the tab is simply gone. `pagehide` and the hidden `visibilitychange` are
   * the last events that reliably fire — without them the debounce in flight
   * is lost, and the book reopens up to a page behind where it was left, which
   * is exactly the moment a reader stops trusting the app to hold their place.
   */
  useEffect(() => {
    const onHide = () => flushProgress()
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushProgress()
    }
    window.addEventListener('pagehide', onHide)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', onHide)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [flushProgress])

  // And on unmount, so closing the book immediately still records the place.
  useEffect(() => flushProgress, [flushProgress])

  const goToPage = useCallback(
    (n: number) => setPage(Math.min(Math.max(1, n), Math.max(1, pageCount))),
    [pageCount],
  )

  const step = useCallback(
    (direction: 1 | -1) => {
      setPage((current) => {
        if (!isDouble) return Math.min(Math.max(1, current + direction), pageCount)
        const nextSpread = spreadForPage(current) + direction
        if (nextSpread < 0) return current
        if (nextSpread > lastSpread(pageCount)) return current
        const { left, right } = spreadPages(nextSpread, pageCount)
        return right ?? left ?? current
      })
    },
    [isDouble, pageCount],
  )

  const canGoNext = isDouble ? spread < lastSpread(pageCount) : page < pageCount
  const canGoPrev = isDouble ? spread > 0 : page > 1

  return {
    book,
    doc,
    ready,
    error,
    page,
    pageCount,
    spread,
    pages,
    geometry,
    goToPage,
    step,
    canGoNext,
    canGoPrev,
    resumeOffset,
    setOffset,
    progress: pageCount > 0 ? page / pageCount : 0,
  }
}
