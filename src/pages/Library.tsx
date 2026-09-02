import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Plus, Search, X } from 'lucide-react'
import { AppShell } from '@/components/ui/AppShell'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { BookCard } from '@/components/books/BookCard'
import { BookOpenTransition, coverRect, type OpenOrigin } from '@/components/books/BookOpenTransition'
import { BookMenu, type MenuAnchor } from '@/components/books/BookMenu'
import { BookListView } from '@/components/books/BookListView'
import { BookShelfView } from '@/components/books/BookShelfView'
import { CollectionChips, CollectionRail } from '@/components/books/CollectionRail'
import { CollectionPicker } from '@/components/books/CollectionPicker'
import { ContinueCard } from '@/components/books/ContinueCard'
import { ContinueReadingRow } from '@/components/books/ContinueReadingRow'
import { DropZone } from '@/components/books/DropZone'
import { EditBookSheet } from '@/components/books/EditBookSheet'
import { ShelfOrnament } from '@/components/books/ShelfOrnament'
import { ViewToggle } from '@/components/books/ViewToggle'
import { filterBooks, useBooks, useContinueReading } from '@/hooks/useBooks'
import { useBookImport } from '@/hooks/useBookImport'
import { useCollections } from '@/hooks/useCollections'
import { useAdvancedMotion } from '@/hooks/useAdvancedMotion'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { useSettings } from '@/hooks/useSettings'
import { lift, maybe, settle } from '@/lib/motion'
import { booksRepo, collectionsRepo, settingsRepo } from '@/lib/db'
import {
  ALL_BOOKS,
  booksOnShelf,
  selectedCollectionId,
  shelfCounts,
  smartShelf,
  sortBooks,
  SORT_LABELS,
  type ShelfSelection,
} from '@/lib/collections'
import type { Collection, LibrarySort, ShelfView } from '@/types'

const SORTS: LibrarySort[] = ['added', 'recent', 'title', 'author', 'progress', 'manual']

/** A short-lived line of feedback for something the reader just did. */
interface Notice {
  id: number
  text: string
  undo?: () => void
}

export function LibraryPage() {
  const navigate = useNavigate()
  const reduced = useReducedMotion()
  const books = useBooks()
  const collections = useCollections()
  const settings = useSettings()
  const continueReading = useContinueReading(9)
  const fileRef = useRef<HTMLInputElement>(null)

  const [query, setQuery] = useState('')
  const [selection, setSelection] = useState<ShelfSelection>(ALL_BOOKS)
  const [menu, setMenu] = useState<MenuAnchor | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [filing, setFiling] = useState<string | null>(null)
  const [deletingShelf, setDeletingShelf] = useState<Collection | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  /** The book currently being lifted off the shelf and opened (spec §38). */
  const [opening, setOpening] = useState<OpenOrigin | null>(null)
  /** Books that have just arrived, so they can land rather than appear. */
  const [landing, setLanding] = useState<string[]>([])

  const advanced = useAdvancedMotion()
  const booksRef = useRef<typeof books>(books)
  booksRef.current = books
  /** Guards against a second book being opened while one is already opening. */
  const openingRef = useRef(false)

  const { jobs, importFiles, dismiss, duplicate } = useBookImport((id) => {
    setLanding((current) => [...current, id])
    // Cleared once the landing has played. Left in place, the entrance would
    // replay every time the shelf re-sorted or a filter changed, and a book
    // that keeps falling onto the shelf is a book that looks broken.
    window.setTimeout(() => setLanding((current) => current.filter((b) => b !== id)), 1600)
  })

  /**
   * Opening a book.
   *
   * With the set pieces on, the route change waits for the cover to open — the
   * transition owns the navigation and calls back when the book fills the
   * screen. With them off, or when the book has no cover on screen to lift
   * (a search that just changed, a keyboard activation from off-screen), this
   * is what it always was: a navigation.
   */
  const openBook = useCallback(
    (id: string, from?: HTMLElement) => {
      // A sequence is already running. The overlay does not take pointer
      // events, so the shelf underneath is still live for the six hundred
      // milliseconds it plays, and a second click would start a second book
      // opening on top of the first.
      if (openingRef.current) return

      if (!advanced) {
        navigate(`/read/${id}`)
        return
      }
      const book = booksRef.current?.find((b) => b.id === id)
      const rect = coverRect(id, from)
      if (!book || !rect) {
        navigate(`/read/${id}`)
        return
      }
      openingRef.current = true
      setOpening({ book, rect })
    },
    [advanced, navigate],
  )
  const openMenu = useCallback((bookId: string, element: HTMLElement) => setMenu({ bookId, element }), [])

  const say = useCallback((text: string, undo?: () => void) => {
    setNotice({ id: Date.now(), text, undo })
  }, [])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 5000)
    return () => window.clearTimeout(timer)
  }, [notice])

  /* --- what is on screen ------------------------------------------------ */

  const counts = useMemo(() => shelfCounts(books ?? [], collections), [books, collections])

  const currentCollection = useMemo(() => {
    const id = selectedCollectionId(selection)
    return id ? collections.find((c) => c.id === id) : undefined
  }, [selection, collections])

  // A collection deleted from under the current selection would otherwise leave
  // the library showing a shelf that no longer exists, with no way back to it.
  useEffect(() => {
    const id = selectedCollectionId(selection)
    if (id && collections.length > 0 && !collections.some((c) => c.id === id)) setSelection(ALL_BOOKS)
  }, [selection, collections])

  const visible = useMemo(() => {
    if (!books) return []
    return sortBooks(filterBooks(booksOnShelf(books, selection), query), settings.librarySort)
  }, [books, selection, query, settings.librarySort])

  const loading = books === undefined
  const emptyLibrary = !loading && books.length === 0
  const shelfLabel = currentCollection?.name ?? smartShelf(selection)?.label ?? 'Books'

  /* --- continue reading -------------------------------------------------- */

  // The hero belongs to the library as a whole, not to whichever shelf is
  // selected — it is the answer to "what was I reading", and that answer does
  // not change because someone clicked through to Design. It steps aside while
  // they are searching or looking at a particular shelf, where it would be
  // answering a question nobody asked.
  const showContinue = selection === ALL_BOOKS && !query
  const hero = continueReading?.[0]
  const alsoReading = continueReading?.slice(1) ?? []

  /* --- actions ----------------------------------------------------------- */

  const setView = (shelfView: ShelfView) => void settingsRepo.update({ shelfView })
  const setSort = (librarySort: LibrarySort) => void settingsRepo.update({ librarySort })

  function pickFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    if (files.length) void importFiles(files)
    e.target.value = ''
  }

  async function fileBook(target: ShelfSelection, bookId: string) {
    const book = books?.find((b) => b.id === bookId)
    if (!book) return

    if (target === 'finished') {
      if (book.finishedAt !== null) {
        say(`“${book.title}” is already finished`)
        return
      }
      await booksRepo.setFinished(bookId, true)
      say(`“${book.title}” marked as finished`, () => void booksRepo.setFinished(bookId, false))
      return
    }

    const collectionId = selectedCollectionId(target)
    const collection = collectionId ? collections.find((c) => c.id === collectionId) : undefined
    if (!collectionId || !collection) return

    if (book.collectionIds.includes(collectionId)) {
      say(`“${book.title}” is already in ${collection.name}`)
      return
    }
    await collectionsRepo.addBook(bookId, collectionId)
    say(`“${book.title}” filed in ${collection.name}`, () =>
      void collectionsRepo.removeBook(bookId, collectionId),
    )
  }

  /**
   * Moving a book by hand.
   *
   * If the shelf is not already in the reader's own order, their gesture is
   * also a request to *have* one — so the order they are looking at is written
   * down first and becomes the starting arrangement. Doing it the other way
   * round, and refusing the drag until they had found the sort menu, would be
   * the app explaining its data model to someone who just wanted to move a book.
   */
  async function reorderBook(id: string, before: string | null, after: string | null) {
    if (settings.librarySort !== 'manual') {
      const inOrder = sortBooks(books ?? [], settings.librarySort).map((b) => b.id)
      await booksRepo.seedShelfOrder(inOrder)
      await settingsRepo.update({ librarySort: 'manual' })
    }
    await booksRepo.reorder(id, before, after)
  }

  const menuBook = books?.find((b) => b.id === menu?.bookId)
  const editingBook = books?.find((b) => b.id === editing)
  const deletingBook = books?.find((b) => b.id === deleting)
  const filingBook = books?.find((b) => b.id === filing)

  return (
    <AppShell>
      <DropZone onFiles={(files) => void importFiles(files)} />

      {/* Already on the shelf. Three ways out, because all three are things a
          reader genuinely means: they forgot they had it, they want a second
          copy (a marked-up one, an edition), or they picked the wrong file. */}
      <ConfirmDialog
        open={duplicate !== null}
        title="You already have this book."
        body={
          duplicate ? (
            <>
              <span className="font-medium text-ink">{duplicate.match.existing.title}</span> is already
              in your library
              {duplicate.match.renamed ? (
                <> — added as <span className="italic">{duplicate.match.existing.fileName}</span></>
              ) : null}
              . Adding it again keeps both copies, with their own bookmarks and notes.
            </>
          ) : null
        }
        confirmLabel="Open the one I have"
        secondaryLabel="Add anyway"
        cancelLabel="Skip"
        onConfirm={() => {
          const id = duplicate?.match.existing.id
          duplicate?.decide('skip')
          if (id) openBook(id)
        }}
        onSecondary={() => duplicate?.decide('add')}
        onCancel={() => duplicate?.decide('skip')}
      />
      <input ref={fileRef} type="file" accept="application/pdf" multiple onChange={pickFiles} className="hidden" />

      <div className="mx-auto max-w-[1320px] px-6 pb-28 pt-6 md:px-10 md:pb-16 md:pt-14">
        <header className="mb-9 flex flex-wrap items-end justify-between gap-x-6 gap-y-5">
          <div className="min-w-0">
            {/* The greeting is earned, not decorative: it appears only when
                there is a book waiting, and it is followed immediately by which
                one. Said to someone with an empty shelf it would be furniture. */}
            <h1 className="text-display leading-none">{hero ? 'Welcome back.' : 'My Library'}</h1>
            <p className="mt-2 max-w-[46ch] truncate text-[0.875rem] text-ink-muted">
              {hero ? (
                <>
                  <span className="text-ink-secondary">{hero.title}</span> is waiting at page{' '}
                  <span className="tabular-nums text-ink-secondary">{hero.currentPage}</span>.
                </>
              ) : (
                'Your books, exactly where you left them.'
              )}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="relative">
              <Search
                size={15}
                strokeWidth={1.7}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint"
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search your library"
                aria-label="Search your library"
                className="h-10 w-[170px] rounded-full border border-[var(--rule)] bg-[var(--surface)] pl-9 pr-8 text-[0.8125rem] text-ink placeholder:text-ink-faint transition-[width,border-color] duration-200 ease-[var(--ease-paper)] focus:w-[220px] focus:border-[var(--rule-strong)] focus:outline-none"
              />
              {query && (
                <button
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-faint hover:text-ink"
                >
                  <X size={14} strokeWidth={1.8} />
                </button>
              )}
            </div>

            <Button variant="primary" onClick={() => fileRef.current?.click()}>
              <Plus size={16} strokeWidth={2} />
              Add book
            </Button>
          </div>
        </header>

        {loading && <ShelfSkeleton />}

        {emptyLibrary && (
          <EmptyState
            ornament={<ShelfOrnament />}
            headline="My shelf is waiting."
            body="Bring in a book and make yourself at home. Your PDFs stay on this device — nothing is uploaded."
            action={
              <Button variant="primary" size="lg" onClick={() => fileRef.current?.click()}>
                Add your first book
              </Button>
            }
          />
        )}

        {!loading && !emptyLibrary && (
          <>
            {showContinue && hero && (
              <section className="mb-10">
                <ContinueCard book={hero} onOpen={openBook} />
              </section>
            )}
            {showContinue && alsoReading.length > 0 && (
              <ContinueReadingRow books={alsoReading} onOpen={openBook} />
            )}

            <div className="flex gap-9">
              {/* The shelves. A real column on a wide screen, because it is
                  also the drop target, and drag and drop needs somewhere to
                  drop to that is visible while the book is in the air. */}
              <aside className="hidden w-[196px] shrink-0 lg:block">
                <div className="sticky top-8">
                  <CollectionRail
                    collections={collections}
                    counts={counts}
                    selection={selection}
                    onSelect={setSelection}
                    onCreate={(name) => void collectionsRepo.create(name)}
                    onRename={(id, name) => void collectionsRepo.rename(id, name)}
                    onDelete={setDeletingShelf}
                    onReorder={(id, before, after) => void collectionsRepo.reorder(id, before, after)}
                    onDropBook={(target, bookId) => void fileBook(target, bookId)}
                  />
                </div>
              </aside>

              <section className="min-w-0 flex-1">
                <div className="mb-5 lg:hidden">
                  <CollectionChips
                    collections={collections}
                    counts={counts}
                    selection={selection}
                    onSelect={setSelection}
                  />
                </div>

                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-baseline gap-2.5">
                    <h2 className="truncate font-ui text-[0.6875rem] font-medium uppercase tracking-[0.13em] text-ink-muted">
                      {query ? 'Results' : shelfLabel}
                    </h2>
                    <span className="shrink-0 text-[0.6875rem] tabular-nums text-ink-faint">
                      {visible.length} {visible.length === 1 ? 'book' : 'books'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="sr-only" htmlFor="library-sort">
                      Sort books
                    </label>
                    <select
                      id="library-sort"
                      value={settings.librarySort}
                      onChange={(e) => setSort(e.target.value as LibrarySort)}
                      className="h-8 rounded-full border border-[var(--rule)] bg-[var(--surface)] px-3 text-[0.75rem] text-ink-secondary transition-colors duration-150 hover:border-[var(--rule-strong)] focus:outline-none focus-visible:border-[var(--accent)]"
                    >
                      {SORTS.map((sort) => (
                        <option key={sort} value={sort}>
                          {SORT_LABELS[sort]}
                        </option>
                      ))}
                    </select>

                    <ViewToggle value={settings.shelfView} onChange={setView} />
                  </div>
                </div>

                {visible.length === 0 ? (
                  <ShelfEmpty
                    query={query}
                    selection={selection}
                    collectionName={currentCollection?.name}
                    onClearSearch={() => setQuery('')}
                    onShowAll={() => setSelection(ALL_BOOKS)}
                  />
                ) : settings.shelfView === 'shelf' ? (
                  <BookShelfView
                    books={visible}
                    onOpen={openBook}
                    onMenu={openMenu}
                    onReorder={(id, before, after) => void reorderBook(id, before, after)}
                  />
                ) : settings.shelfView === 'list' ? (
                  <BookListView
                    books={visible}
                    collections={collections}
                    onOpen={openBook}
                    onMenu={openMenu}
                  />
                ) : (
                  <motion.div
                    layout={!reduced}
                    className="grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 md:gap-x-7 lg:grid-cols-4 xl:grid-cols-5"
                  >
                    <AnimatePresence mode="popLayout">
                      {visible.map((book) => (
                        <motion.div
                          key={book.id}
                          layout={!reduced}
                          // A book that has just been imported is *placed* on
                          // the shelf: it comes down from above, tips as it
                          // falls, and settles. Every other book on the shelf
                          // simply fades up, because a whole shelf raining
                          // books on every filter change would be a fairground.
                          initial={
                            reduced
                              ? false
                              : landing.includes(book.id) && advanced
                                ? { opacity: 0, y: -150, rotate: 7, scale: 1.05 }
                                : { opacity: 0, y: 14, scale: 0.96 }
                          }
                          animate={{ opacity: 1, y: 0, rotate: 0, scale: 1 }}
                          // A removed book slides off the shelf rather than
                          // blinking out (spec §20). With the set pieces off it
                          // just goes — but the shelf still closes the gap,
                          // because `layout` is ordinary motion, not a flourish.
                          exit={
                            reduced || !advanced
                              ? { opacity: 0, transition: { duration: 0.14 } }
                              : { opacity: 0, x: -26, rotate: -5, scale: 0.94 }
                          }
                          transition={
                            landing.includes(book.id) && advanced && !reduced
                              ? // Under-damped on purpose: it lands, gives a
                                // little, and settles. Critically damped, the
                                // same drop reads as a slide.
                                { type: 'spring', stiffness: 220, damping: 17, mass: 1.1 }
                              : maybe(settle, reduced)
                          }
                        >
                          <BookCard book={book} onOpen={openBook} onMenu={openMenu} />
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </motion.div>
                )}
              </section>
            </div>
          </>
        )}
      </div>

      {/* Import activity and shelf feedback, bottom-left, out of the way. */}
      <div className="pointer-events-none fixed bottom-20 left-6 z-40 flex flex-col gap-2 md:bottom-6 md:left-[228px]">
        <AnimatePresence>
          {notice && (
            <motion.div
              key={notice.id}
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.97 }}
              transition={maybe(lift, reduced)}
              className="pointer-events-auto flex max-w-[340px] items-center gap-3 rounded-full border border-[var(--rule)] bg-[var(--surface-raised)] py-2 pl-4 pr-2 shadow-[var(--shadow-lift)]"
            >
              <p className="min-w-0 flex-1 truncate text-[0.75rem] text-ink-secondary">{notice.text}</p>
              {notice.undo && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="shrink-0"
                  onClick={() => {
                    notice.undo?.()
                    setNotice(null)
                  }}
                >
                  Undo
                </Button>
              )}
            </motion.div>
          )}

          {jobs.map((job) => (
            <motion.div
              key={job.id}
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.97 }}
              transition={maybe(lift, reduced)}
              className="pointer-events-auto flex max-w-[300px] items-center gap-3 rounded-full border border-[var(--rule)] bg-[var(--surface-raised)] py-2 pl-3.5 pr-2 shadow-[var(--shadow-lift)]"
            >
              {job.status === 'reading' && (
                <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-[1.5px] border-[var(--rule-strong)] border-t-[var(--accent)]" />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-[0.75rem] text-ink">{job.fileName}</p>
                {job.error && <p className="truncate text-[0.6875rem] text-[#a13b3b]">{job.error}</p>}
                {job.status === 'reading' && <p className="text-[0.6875rem] text-ink-faint">Reading pages…</p>}
                {job.status === 'done' && <p className="text-[0.6875rem] text-ink-faint">Added to your shelf</p>}
              </div>
              <button
                onClick={() => dismiss(job.id)}
                aria-label="Dismiss"
                className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-ink-faint hover:bg-[var(--accent-wash)] hover:text-ink"
              >
                <X size={13} strokeWidth={1.8} />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {opening && (
        <BookOpenTransition
          origin={opening}
          onDone={() => {
            const id = opening.book.id
            setOpening(null)
            openingRef.current = false
            navigate(`/read/${id}`)
          }}
        />
      )}

      {menu && menuBook && (
        <BookMenu
          anchor={menu}
          onClose={() => setMenu(null)}
          onOpen={openBook}
          onEdit={setEditing}
          onDelete={setDeleting}
          onFile={setFiling}
          finished={menuBook.finishedAt !== null}
          onToggleFinished={(id) => {
            const next = menuBook.finishedAt === null
            void booksRepo.setFinished(id, next)
            say(next ? `“${menuBook.title}” marked as finished` : `“${menuBook.title}” back in progress`)
          }}
          collectionName={currentCollection?.name}
          onRemoveFromCollection={
            currentCollection
              ? (id) => {
                  const collection = currentCollection
                  void collectionsRepo.removeBook(id, collection.id)
                  say(`“${menuBook.title}” removed from ${collection.name}`, () =>
                    void collectionsRepo.addBook(id, collection.id),
                  )
                }
              : undefined
          }
        />
      )}

      <EditBookSheet book={editingBook} open={editing !== null} onClose={() => setEditing(null)} />

      <CollectionPicker
        book={filingBook}
        collections={collections}
        open={filing !== null}
        onClose={() => setFiling(null)}
      />

      <ConfirmDialog
        open={deleting !== null}
        title="Remove from your library?"
        body={
          <>
            <span className="font-medium text-ink">{deletingBook?.title}</span> — your locally stored PDF and all
            reading data for it will be removed from this device. This cannot be undone.
          </>
        }
        confirmLabel="Remove book"
        destructive
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) void booksRepo.remove(deleting)
          setDeleting(null)
        }}
      />

      <ConfirmDialog
        open={deletingShelf !== null}
        title="Delete this collection?"
        body={
          <>
            <span className="font-medium text-ink">{deletingShelf?.name}</span> will be removed. The{' '}
            {counts.get(`collection:${deletingShelf?.id}`) ?? 0} books on it stay in your library.
          </>
        }
        confirmLabel="Delete collection"
        destructive
        onCancel={() => setDeletingShelf(null)}
        onConfirm={() => {
          if (deletingShelf) void collectionsRepo.remove(deletingShelf.id)
          setDeletingShelf(null)
        }}
      />
    </AppShell>
  )
}

/**
 * Nothing here — but for one of several different reasons, and they want
 * different sentences and different ways out.
 */
function ShelfEmpty({
  query,
  selection,
  collectionName,
  onClearSearch,
  onShowAll,
}: {
  query: string
  selection: ShelfSelection
  collectionName?: string
  onClearSearch: () => void
  onShowAll: () => void
}) {
  if (query) {
    return (
      <EmptyState
        headline="Nothing on the shelf by that name."
        body={`No book matches “${query}”. Try an author, a tag, or part of the title.`}
        action={
          <Button variant="secondary" onClick={onClearSearch}>
            Clear search
          </Button>
        }
      />
    )
  }

  if (collectionName) {
    return (
      <EmptyState
        headline={`${collectionName} is empty.`}
        body="Drag a book onto this collection in the sidebar, or use a book's menu to add it here."
        action={
          <Button variant="secondary" onClick={onShowAll}>
            Show all books
          </Button>
        }
      />
    )
  }

  const shelf = smartShelf(selection)
  return (
    <EmptyState
      headline={shelf?.label ?? 'Nothing here.'}
      body={shelf?.empty ?? 'This shelf is empty.'}
      action={
        <Button variant="secondary" onClick={onShowAll}>
          Show all books
        </Button>
      }
    />
  )
}

/** Book-shaped skeletons — never a spinner on the shelf (spec §30). */
function ShelfSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 md:gap-x-7 lg:grid-cols-4 xl:grid-cols-5">
      {Array.from({ length: 10 }).map((_, i) => (
        <div key={i} className="animate-pulse" style={{ animationDelay: `${i * 60}ms` }}>
          <div className="aspect-[2/3] rounded-[2px_4px_4px_2px] bg-[var(--surface-sunken)]" />
          <div className="mt-3 h-2.5 w-4/5 rounded bg-[var(--surface-sunken)]" />
          <div className="mt-2 h-2.5 w-1/2 rounded bg-[var(--surface-sunken)]" />
        </div>
      ))}
    </div>
  )
}
