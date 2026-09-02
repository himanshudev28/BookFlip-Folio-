import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowLeft,
  Bookmark as BookmarkIcon,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  PenLine,
  Search,
  Settings2,
} from 'lucide-react'
import { BookSpread } from '@/components/reader/BookSpread'
import { ScrollReader } from '@/components/reader/ScrollReader'
import { cn } from '@/lib/cn'
import { SelectionToolbar } from '@/components/reader/SelectionToolbar'
import { NoteDialog } from '@/components/reader/NoteDialog'
import { InkToolbar } from '@/components/reader/InkToolbar'
import type { ActiveTool } from '@/components/reader/AnnotationLayer'
import { ReaderSettings } from '@/components/reader/ReaderSettings'
import { ReaderBackdrop } from '@/components/reader/ReaderBackdrop'
import { SearchPanel } from '@/components/reader/SearchPanel'
import { SearchHitsContext, useBookSearch, useSearchHitsValue } from '@/hooks/useBookSearch'
import { useBackdrop } from '@/hooks/useBackdrop'
import { useReadingClock } from '@/hooks/useReadingClock'
import { Sheet } from '@/components/ui/Sheet'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { useReader } from '@/hooks/useReader'
import { useSettings } from '@/hooks/useSettings'
import { useElementSize } from '@/hooks/useElementSize'
import { useAutoHideChrome } from '@/hooks/useAutoHideChrome'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { useBookBookmarks } from '@/hooks/useBookmarks'
import { useTextSelection } from '@/hooks/useTextSelection'
import { annotationsRepo, bookmarksRepo, highlightsRepo } from '@/lib/db'
import { NIB } from '@/lib/ink'
import type { HighlightColor, InkColor } from '@/types'
import { maybe, micro } from '@/lib/motion'

/** Below this the spread is cramped, so the reader falls back to one page. */
const DOUBLE_PAGE_MIN_WIDTH = 900

export function ReaderPage() {
  const { bookId } = useParams<{ bookId: string }>()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const settings = useSettings()
  const reduced = useReducedMotion()

  const [stageRef, stage] = useElementSize<HTMLDivElement>()
  const backdropUrl = useBackdrop(settings.backdrop)
  const [searchOpen, setSearchOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [resumeAsked, setResumeAsked] = useState(false)
  /** The page the book was reopened at, shown once as a note, not a question. */
  const [resumedAt, setResumedAt] = useState<number | null>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const [noteOpen, setNoteOpen] = useState(false)
  const [inkOpen, setInkOpen] = useState(false)
  const [tool, setTool] = useState<ActiveTool>(null)
  const [inkColor, setInkColor] = useState<InkColor>('ink')
  const [inkWidth, setInkWidth] = useState(NIB.pen[1])
  const bookRef = useRef<HTMLDivElement>(null)

  // Narrow viewports always read single-page, whatever the stored preference.
  const canDouble = stage.width >= DOUBLE_PAGE_MIN_WIDTH
  // Only the *spread* needs the width. Narrowing used to force 'single'
  // outright, which silently took scrolling away on every phone — the device
  // where a continuous column is most often what someone wants.
  const pageMode = settings.pageMode === 'double' && !canDouble ? 'single' : settings.pageMode
  const isScroll = pageMode === 'scroll'

  const {
    book,
    doc,
    ready,
    error,
    page,
    pageCount,
    geometry,
    goToPage,
    step,
    canGoNext,
    canGoPrev,
    progress,
    resumeOffset,
    setOffset,
  } = useReader({
      bookId,
      pageMode,
      zoomMode: settings.zoomMode,
      customZoom: settings.customZoom,
      // The stage's own padding already reserves room for the overlaid
      // toolbars, and ResizeObserver reports the content box — which excludes
      // that padding. Subtracting it again here shrank the page by a further
      // 48px, which on a 390px phone is 14% of the whole reading area.
      viewport: { width: stage.width, height: stage.height },
    })

  const search = useBookSearch(doc)
  const searchHits = useSearchHitsValue(search.hitsByPage, search.activeHit)

  /**
   * Jumping to a result.
   *
   * `goToPage`, not a page turn: a result forty pages away should not animate
   * forty sheets, and the reader asked to *be* somewhere rather than to travel
   * there. The panel stays open, because finding one match is rarely the end of
   * looking.
   */
  const jumpToHit = useCallback(
    (hit: { pageNumber: number }) => {
      goToPage(hit.pageNumber)
    },
    [goToPage],
  )

  const closeSearch = useCallback(() => {
    setSearchOpen(false)
    search.clear()
  }, [search])

  // Only once the book is actually open: the seconds spent waiting for a PDF
  // to parse are not reading.
  useReadingClock(bookId, page, ready)

  const bookmarks = useBookBookmarks(bookId)
  const isBookmarked = bookmarks?.some((b) => b.pageNumber === page) ?? false

  const chrome = useAutoHideChrome(
    settings.chromeMode === 'auto-hide',
    // The search panel is anchored under the top bar. Letting the bar retire
    // from under it leaves the panel floating over the page attached to
    // nothing — so it counts as chrome held open, like the settings sheet.
    settingsOpen || noteOpen || inkOpen || searchOpen,
  )

  const { selection, clear: clearSelection } = useTextSelection(ready && !noteOpen && tool === null)

  // Scanned books have no text to select. Told once, quietly, rather than
  // leaving the reader to wonder why highlighting does nothing.
  const [scanned, setScanned] = useState(false)
  useEffect(() => {
    if (!doc || !ready) return
    let cancelled = false
    void doc.hasSelectableText(page).then((has) => {
      if (!cancelled) setScanned(!has)
    })
    return () => {
      cancelled = true
    }
  }, [doc, ready, page])

  const saveHighlight = useCallback(
    async (color: HighlightColor, note = '') => {
      if (!bookId || !selection) return
      const { anchor } = selection
      await highlightsRepo.add({
        bookId,
        pageNumber: anchor.pageNumber,
        text: anchor.text,
        color,
        position: { rects: anchor.rects, startItem: anchor.startItem, endItem: anchor.endItem },
        note,
      })
      clearSelection()
    },
    [bookId, selection, clearSelection],
  )

  /**
   * Picking up where they left off (spec §17).
   *
   * The book is already open at the right page — `useReader` restores it from
   * the record before the first paint, and in the scrolling view at the exact
   * place on that page. So this is not a question. It used to be one, and the
   * question was strange: a dialog asking "continue from page 214?" while
   * showing page 214, whose only real option was to throw the place away.
   *
   * What is left is a note saying where they are and one quiet way back to the
   * beginning. It retires on its own.
   */
  useEffect(() => {
    if (!ready || !book || resumeAsked) return
    setResumeAsked(true)
    const target = Number(params.get('page'))
    if (target > 0) {
      goToPage(target)
      return
    }
    if (book.currentPage > 1 && book.progress > 0) setResumedAt(book.currentPage)
  }, [ready, book, resumeAsked, params, goToPage])

  // Long enough to read and act on, short enough not to become furniture.
  useEffect(() => {
    if (resumedAt === null) return
    const timer = window.setTimeout(() => setResumedAt(null), 7000)
    return () => window.clearTimeout(timer)
  }, [resumedAt])

  /** Turns are dispatched to the spread so buttons and keys animate like a drag. */
  const requestTurn = useCallback(
    (direction: 1 | -1) => {
      // A scrolling column has no sheet to animate, and no `[data-book]` to
      // dispatch to — the request is simply a move, and ScrollReader animates
      // the travel to it. Without this branch the page buttons and the arrow
      // keys are silently dead in scroll mode.
      if (isScroll) {
        step(direction)
        return
      }
      bookRef.current
        ?.querySelector('[data-book]')
        ?.dispatchEvent(new CustomEvent('folio:turn', { detail: direction }))
    },
    [isScroll, step],
  )

  const chooseTool = useCallback((next: ActiveTool) => {
    setTool(next)
    // Each tool remembers its own sensible nib: a highlighter as thin as a pen
    // is useless, and a pen as fat as a highlighter cannot be written with.
    if (next === 'pen') setInkWidth(NIB.pen[1])
    if (next === 'highlighter') setInkWidth(NIB.highlighter[1])
  }, [])

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen()
      } else {
        await document.documentElement.requestFullscreen()
      }
    } catch {
      /* Denied or unsupported — not worth interrupting reading over. */
    }
  }, [])

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement !== null)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  // Keyboard (spec §26). Ignored while the user is typing or has a selection
  // they are about to act on.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.closest('input, textarea, [contenteditable]')) return

      // Search inside the book, on the shortcut every reader already knows.
      // Checked before the switch because the browser's own find bar is the
      // wrong tool here — it can only see the page currently rasterised.
      if ((e.metaKey || e.ctrlKey) && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault()
        setSearchOpen(true)
        return
      }
      // Everything below is a bare key. Without this, Cmd+F would also toggle
      // fullscreen on the way past, and Cmd+B would drop a bookmark.
      if (e.metaKey || e.ctrlKey || e.altKey) return

      switch (e.key) {
        case 'ArrowRight':
        case ' ':
          e.preventDefault()
          requestTurn(settings.readingDirection === 'rtl' ? -1 : 1)
          break
        case 'ArrowLeft':
          e.preventDefault()
          requestTurn(settings.readingDirection === 'rtl' ? 1 : -1)
          break
        case 'b':
        case 'B':
          if (bookId) void bookmarksRepo.toggle(bookId, page)
          break
        case 'f':
        case 'F':
          void toggleFullscreen()
          break
        case 'Escape':
          if (searchOpen) closeSearch()
          else if (tool !== null) setTool(null)
          else if (inkOpen) setInkOpen(false)
          else if (settingsOpen) setSettingsOpen(false)
          else if (document.fullscreenElement) void document.exitFullscreen()
          else navigate('/library')
          break
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [bookId, page, settingsOpen, inkOpen, tool, searchOpen, closeSearch, settings.readingDirection, navigate, requestTurn, toggleFullscreen])

  if (error) {
    return (
      <div className="grid min-h-dvh place-items-center bg-[var(--ground)] px-6 text-center">
        <div>
          <h1 className="font-display text-[1.75rem]">This book won’t open.</h1>
          <p className="mt-2 text-[0.875rem] text-ink-muted">{error}</p>
          <Button variant="secondary" className="mt-6" onClick={() => navigate('/library')}>
            Back to library
          </Button>
        </div>
      </div>
    )
  }

  const chromeVisible = chrome.visible

  return (
    <div
      data-paper={settings.paperMode}
      className="relative flex h-dvh flex-col overflow-hidden bg-[var(--ground)]"
      style={
        settings.paperMode === 'dark'
          ? { background: '#0e0c0a' }
          : settings.paperMode === 'warm'
            ? { background: '#e8dcc4' }
            : undefined
      }
    >
      <ReaderBackdrop url={backdropUrl} dim={settings.backdropDim} />

      {/* Top bar */}
      <AnimatePresence>
        {chromeVisible && (
          <motion.header
            initial={reduced ? { opacity: 0 } : { y: -52, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { y: -52, opacity: 0 }}
            transition={maybe({ type: 'spring', stiffness: 380, damping: 34 }, reduced)}
            className="absolute inset-x-0 top-0 z-30 flex items-center gap-2 border-b border-[var(--rule)] bg-[var(--surface)]/88 px-3 py-2 backdrop-blur-md"
          >
            <IconButton label="Back to library" onClick={() => navigate('/library')}>
              <ArrowLeft size={18} strokeWidth={1.6} />
            </IconButton>

            <div className="min-w-0 flex-1 px-1">
              <p className="truncate text-[0.8125rem] font-medium text-ink">{book?.title ?? 'Opening…'}</p>
              {book?.author && <p className="truncate text-[0.6875rem] text-ink-muted">{book.author}</p>}
            </div>

            <span className="hidden shrink-0 text-[0.6875rem] tabular-nums text-ink-muted sm:block">
              {Math.round(progress * 100)}%
            </span>

            <IconButton
              label="Search in this book"
              // Closing from here clears the query too, so the button and the
              // panel's own X do the same thing rather than leaving a stale
              // search to reappear on the next open.
              onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
              className={searchOpen ? 'text-[var(--accent)]' : undefined}
            >
              <Search size={17} strokeWidth={1.7} />
            </IconButton>
            <IconButton
              label={isBookmarked ? 'Remove bookmark' : 'Bookmark this page'}
              onClick={() => bookId && void bookmarksRepo.toggle(bookId, page)}
              className={isBookmarked ? 'text-[var(--accent)]' : undefined}
            >
              <BookmarkIcon size={17} strokeWidth={1.7} fill={isBookmarked ? 'currentColor' : 'none'} />
            </IconButton>
            <IconButton label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'} onClick={toggleFullscreen}>
              {fullscreen ? <Minimize2 size={17} strokeWidth={1.6} /> : <Maximize2 size={17} strokeWidth={1.6} />}
            </IconButton>
            <IconButton
              label={inkOpen ? 'Put the pens away' : 'Pen and highlighter'}
              onClick={() => {
                const next = !inkOpen
                setInkOpen(next)
                if (!next) setTool(null)
                else chooseTool('pen')
              }}
              className={inkOpen ? 'text-[var(--accent)]' : undefined}
            >
              <PenLine size={17} strokeWidth={1.7} />
            </IconButton>
            <IconButton label="Reading settings" onClick={() => setSettingsOpen(true)}>
              <Settings2 size={17} strokeWidth={1.6} />
            </IconButton>
          </motion.header>
        )}
      </AnimatePresence>

      {/* Stage */}
      <div
        ref={stageRef}
        // `relative z-10`: the backdrop is an absolutely positioned sibling, and
        // an in-flow block would otherwise paint underneath it.
        className={cn(
          'relative z-10 flex-1 overflow-hidden px-4 pb-20 pt-16 md:px-8 md:pb-16 md:pt-14',
          // A spread is centred in the stage; a column fills it and scrolls.
          isScroll ? 'flex flex-col' : 'grid place-items-center',
        )}
      >
        <SearchHitsContext.Provider value={searchHits}>
          {isScroll ? (
            doc && geometry && ready ? (
              <ScrollReader
                doc={doc}
                geometry={geometry}
                page={page}
                pageCount={pageCount}
                onPageChange={goToPage}
                resumeOffset={resumeOffset}
                onOffsetChange={setOffset}
                bookId={bookId}
                tool={tool}
                inkColor={inkColor}
                inkWidth={inkWidth}
              />
            ) : (
              <div className="grid flex-1 place-items-center">
                <OpeningBook />
              </div>
            )
          ) : (
            <div ref={bookRef}>
              {doc && geometry && ready ? (
                <BookSpread
                  doc={doc}
                  geometry={geometry}
                  page={page}
                  pageCount={pageCount}
                  isDouble={pageMode === 'double'}
                  animationMode={settings.animationMode}
                  flipStyle={settings.flipStyle}
                  reducedMotion={reduced}
                  soundVolume={settings.soundVolume}
                  bookmarked={isBookmarked}
                  bookId={bookId}
                  tool={tool}
                  inkColor={inkColor}
                  inkWidth={inkWidth}
                  onTurn={(d) => step(d)}
                  onEdgeTap={(d) => step(d)}
                />
              ) : (
                <OpeningBook />
              )}
            </div>
          )}
        </SearchHitsContext.Provider>
      </div>

      {searchOpen && <SearchPanel search={search} onJump={jumpToHit} onClose={closeSearch} />}

      {/* Bottom controls */}
      <AnimatePresence>
        {chromeVisible && (
          <motion.footer
            initial={reduced ? { opacity: 0 } : { y: 56, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { y: 56, opacity: 0 }}
            transition={maybe({ type: 'spring', stiffness: 380, damping: 34 }, reduced)}
            className="absolute inset-x-0 bottom-0 z-30 border-t border-[var(--rule)] bg-[var(--surface)]/88 px-3 py-2 backdrop-blur-md"
          >
            <div className="mx-auto flex max-w-[560px] items-center gap-3">
              <IconButton label="Previous page" disabled={!canGoPrev} onClick={() => requestTurn(-1)}>
                <ChevronLeft size={19} strokeWidth={1.7} />
              </IconButton>

              <div className="flex-1">
                <input
                  type="range"
                  min={1}
                  max={Math.max(1, pageCount)}
                  value={page}
                  onChange={(e) => goToPage(Number(e.target.value))}
                  aria-label="Page"
                  className="w-full accent-[var(--accent)]"
                />
                <p className="mt-0.5 text-center text-[0.6875rem] tabular-nums text-ink-muted">
                  page {page} of {pageCount || '—'}
                </p>
              </div>

              <IconButton label="Next page" disabled={!canGoNext} onClick={() => requestTurn(1)}>
                <ChevronRight size={19} strokeWidth={1.7} />
              </IconButton>
            </div>
          </motion.footer>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {inkOpen && (
          <InkToolbar
            tool={tool}
            setTool={chooseTool}
            color={inkColor}
            setColor={setInkColor}
            width={inkWidth}
            setWidth={setInkWidth}
            onClearPage={() => {
              if (!bookId) return
              const pages = pageMode === 'double' ? [page - 1, page, page + 1] : [page]
              for (const n of pages) if (n > 0) void annotationsRepo.clearPage(bookId, n)
            }}
            onClose={() => {
              setInkOpen(false)
              setTool(null)
            }}
          />
        )}
      </AnimatePresence>

      {/* A scanned page cannot be highlighted; say so once, unobtrusively. */}
      <AnimatePresence>
        {scanned && chromeVisible && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={maybe(micro, reduced)}
            className="pointer-events-none absolute left-1/2 top-16 z-20 -translate-x-1/2 rounded-full border border-[var(--rule)] bg-[var(--surface-raised)]/92 px-3.5 py-1.5 text-[0.6875rem] text-ink-muted shadow-[var(--shadow-sm)] backdrop-blur-sm"
          >
            Scanned pages — no text to select or highlight
          </motion.div>
        )}
      </AnimatePresence>

      {/* Where we picked up */}
      <AnimatePresence>
        {resumedAt !== null && (
          <motion.div
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
            transition={maybe(micro, reduced)}
            className="absolute bottom-20 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 whitespace-nowrap rounded-full border border-[var(--rule)] bg-[var(--surface-raised)] py-2 pl-4 pr-2 shadow-[var(--shadow-lift)]"
          >
            <span className="text-[0.8125rem] text-ink-secondary">
              Picked up at page {resumedAt}
              <span className="mx-1.5 text-[var(--rule-strong)]">·</span>
              <span className="tabular-nums text-ink-muted">{Math.round((book?.progress ?? 0) * 100)}%</span>
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                goToPage(1)
                setResumedAt(null)
              }}
            >
              Start over
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {selection && !noteOpen && (
          <SelectionToolbar
            selection={selection}
            onHighlight={(color) => void saveHighlight(color)}
            onNote={() => setNoteOpen(true)}
            onCopy={() => void navigator.clipboard?.writeText(selection.anchor.text)}
          />
        )}
      </AnimatePresence>

      <NoteDialog
        open={noteOpen}
        passage={selection?.anchor.text ?? ''}
        onCancel={() => setNoteOpen(false)}
        onSave={(note) => {
          void saveHighlight('yellow', note)
          setNoteOpen(false)
        }}
      />

      <Sheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Reading"
        subtitle="How this book behaves."
        width="sm"
      >
        <ReaderSettings settings={settings} canDouble={canDouble} />
      </Sheet>
    </div>
  )
}

/** Paper-coloured placeholder while the PDF opens — never a spinner (spec §30). */
function OpeningBook() {
  return (
    <div className="flex gap-1">
      {[0, 1].map((i) => (
        <div
          key={i}
          className="h-[62vh] w-[24vw] max-w-[380px] animate-pulse rounded-sm bg-[var(--paper)] shadow-[var(--shadow-raised)]"
          style={{ animationDelay: `${i * 140}ms`, animationDuration: '2.1s' }}
        />
      ))}
    </div>
  )
}
