import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { searchBook, SearchCancelled, type SearchHit, type SearchProgress } from '@/lib/pdf/search'
import type { PdfDocument } from '@/lib/pdf/PdfDocument'

/** Below this, every book returns thousands of hits and none of them help. */
const MIN_QUERY = 2
/** Long enough that typing does not start a scan per keystroke. */
const DEBOUNCE_MS = 220
/**
 * How often partial results are pushed into React while a scan runs.
 *
 * The scan reports every page. On a 900-page book that is 900 renders of a
 * growing list, which costs far more than the extraction it is reporting on.
 */
const FLUSH_MS = 110

export interface BookSearch {
  query: string
  setQuery: (value: string) => void
  hits: SearchHit[]
  hitsByPage: Map<number, SearchHit[]>
  /** -1 until the reader picks one; nothing moves on its own while they type. */
  activeIndex: number
  activeHit: SearchHit | null
  scanning: boolean
  progress: SearchProgress | null
  /** True once a scan has finished and found nothing. */
  empty: boolean
  select: (index: number) => SearchHit | null
  step: (delta: 1 | -1) => SearchHit | null
  clear: () => void
}

/**
 * Searching the open book.
 *
 * The scan is cancellable and restarts on every settled query, because a reader
 * types "mach", "machi", "machin" in under a second and only the last of those
 * is worth a pass over the book. `AbortController` rather than a stale-closure
 * flag, so a scan already inside `getTextContent` stops at the next page rather
 * than running to the end of the book unobserved.
 */
export function useBookSearch(doc: PdfDocument | null): BookSearch {
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[]>([])
  const [activeIndex, setActiveIndex] = useState(-1)
  const [scanning, setScanning] = useState(false)
  const [progress, setProgress] = useState<SearchProgress | null>(null)
  const [settled, setSettled] = useState(false)

  const abort = useRef<AbortController | null>(null)

  useEffect(() => {
    abort.current?.abort()
    setActiveIndex(-1)
    setSettled(false)

    const trimmed = query.trim()
    if (!doc || trimmed.length < MIN_QUERY) {
      setHits([])
      setProgress(null)
      setScanning(false)
      return
    }

    const controller = new AbortController()
    abort.current = controller

    const timer = window.setTimeout(() => {
      setHits([])
      setScanning(true)

      // Results accumulate here and are flushed on a timer. Assigning straight
      // to state per page would re-render the list once per page scanned.
      let buffer: SearchHit[] = []
      let lastFlush = 0

      const flush = (force: boolean) => {
        const now = performance.now()
        if (!force && (buffer.length === 0 || now - lastFlush < FLUSH_MS)) return
        lastFlush = now
        if (buffer.length === 0) return
        const batch = buffer
        buffer = []
        setHits((current) => [...current, ...batch])
      }

      void searchBook(doc, trimmed, {
        signal: controller.signal,
        onBatch: (pageHits, next) => {
          if (controller.signal.aborted) return
          buffer.push(...pageHits)
          setProgress(next)
          flush(next.done)
        },
      })
        .then(() => {
          if (controller.signal.aborted) return
          flush(true)
          setScanning(false)
          setSettled(true)
        })
        .catch((err) => {
          if (err instanceof SearchCancelled || controller.signal.aborted) return
          console.error('search failed', err)
          setScanning(false)
          setSettled(true)
        })
    }, DEBOUNCE_MS)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [doc, query])

  // Cancel any scan still running when the reader leaves the book.
  useEffect(() => () => abort.current?.abort(), [])

  const hitsByPage = useMemo(() => {
    const map = new Map<number, SearchHit[]>()
    for (const hit of hits) {
      const list = map.get(hit.pageNumber)
      if (list) list.push(hit)
      else map.set(hit.pageNumber, [hit])
    }
    return map
  }, [hits])

  const select = useCallback(
    (index: number): SearchHit | null => {
      if (index < 0 || index >= hits.length) return null
      setActiveIndex(index)
      return hits[index]
    },
    [hits],
  )

  const step = useCallback(
    (delta: 1 | -1): SearchHit | null => {
      if (hits.length === 0) return null
      // From nothing, forward means the first and back means the last — which
      // is what a reader who has just typed a query and pressed Enter expects.
      const next =
        activeIndex === -1
          ? delta === 1
            ? 0
            : hits.length - 1
          : (activeIndex + delta + hits.length) % hits.length
      setActiveIndex(next)
      return hits[next]
    },
    [hits, activeIndex],
  )

  const clear = useCallback(() => {
    abort.current?.abort()
    setQuery('')
    setHits([])
    setActiveIndex(-1)
    setProgress(null)
    setScanning(false)
    setSettled(false)
  }, [])

  return {
    query,
    setQuery,
    hits,
    hitsByPage,
    activeIndex,
    activeHit: activeIndex >= 0 ? (hits[activeIndex] ?? null) : null,
    scanning,
    progress,
    empty: settled && hits.length === 0 && query.trim().length >= MIN_QUERY,
    select,
    step,
    clear,
  }
}

// --------------------------------------------------------------------------

interface SearchHitsValue {
  hitsByPage: Map<number, SearchHit[]>
  activeHit: SearchHit | null
}

const EMPTY: SearchHitsValue = { hitsByPage: new Map(), activeHit: null }

/**
 * Carries hits down to the pages.
 *
 * Context rather than props, for the same reason `HighlightLayer` subscribes to
 * the database itself: `PageSurface` is memoised, and that memo is what keeps a
 * page turn off the React tree entirely. Threading search results through it as
 * a prop would re-render every page on every keystroke — and take the turn
 * animation with it.
 *
 * Context updates cross a memo boundary, so the hit layer inside a page still
 * re-renders while the page itself does not.
 */
export const SearchHitsContext = createContext<SearchHitsValue>(EMPTY)

export function useSearchHitsValue(hitsByPage: Map<number, SearchHit[]>, activeHit: SearchHit | null): SearchHitsValue {
  return useMemo(() => ({ hitsByPage, activeHit }), [hitsByPage, activeHit])
}

/** The hits on one page, and which of them is the one being looked at. */
export function usePageSearchHits(pageNumber: number): { hits: SearchHit[]; activeIndex: number } {
  const { hitsByPage, activeHit } = useContext(SearchHitsContext)
  const hits = hitsByPage.get(pageNumber)
  if (!hits) return { hits: [], activeIndex: -1 }
  return {
    hits,
    activeIndex: activeHit && activeHit.pageNumber === pageNumber ? hits.indexOf(activeHit) : -1,
  }
}
