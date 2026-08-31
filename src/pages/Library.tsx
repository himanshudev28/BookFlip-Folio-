import { useCallback, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Plus, Search, X } from 'lucide-react'
import { AppShell } from '@/components/ui/AppShell'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { BookCard } from '@/components/books/BookCard'
import { BookMenu, type MenuAnchor } from '@/components/books/BookMenu'
import { ContinueReadingRow } from '@/components/books/ContinueReadingRow'
import { DropZone } from '@/components/books/DropZone'
import { EditBookSheet } from '@/components/books/EditBookSheet'
import { ShelfOrnament } from '@/components/books/ShelfOrnament'
import { filterBooks, useBooks, useContinueReading } from '@/hooks/useBooks'
import { useBookImport } from '@/hooks/useBookImport'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { lift, maybe, settle } from '@/lib/motion'
import { booksRepo } from '@/lib/db'

export function LibraryPage() {
  const navigate = useNavigate()
  const reduced = useReducedMotion()
  const books = useBooks()
  const continueReading = useContinueReading()
  const fileRef = useRef<HTMLInputElement>(null)

  const [query, setQuery] = useState('')
  const [menu, setMenu] = useState<MenuAnchor | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)

  const { jobs, importFiles, dismiss } = useBookImport()

  const filtered = useMemo(() => (books ? filterBooks(books, query) : []), [books, query])
  const editingBook = books?.find((b) => b.id === editing)
  const deletingBook = books?.find((b) => b.id === deleting)

  const openBook = useCallback((id: string) => navigate(`/read/${id}`), [navigate])
  const openMenu = useCallback((bookId: string, element: HTMLElement) => setMenu({ bookId, element }), [])

  function pickFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    if (files.length) void importFiles(files)
    e.target.value = ''
  }

  const loading = books === undefined
  const empty = !loading && books.length === 0
  const noResults = !loading && books.length > 0 && filtered.length === 0

  return (
    <AppShell>
      <DropZone onFiles={(files) => void importFiles(files)} />
      <input ref={fileRef} type="file" accept="application/pdf" multiple onChange={pickFiles} className="hidden" />

      <div className="mx-auto max-w-[1180px] px-6 pb-28 pt-10 md:px-10 md:pb-16 md:pt-14">
        <header className="mb-10 flex flex-wrap items-end justify-between gap-6">
          <div>
            <h1 className="text-display leading-none">My Library</h1>
            <p className="mt-2 text-[0.875rem] text-ink-muted">Your books, exactly where you left them.</p>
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
                className="h-10 w-[190px] rounded-full border border-[var(--rule)] bg-[var(--surface)] pl-9 pr-8 text-[0.8125rem] text-ink placeholder:text-ink-faint transition-[width,border-color] duration-200 ease-[var(--ease-paper)] focus:w-[230px] focus:border-[var(--rule-strong)] focus:outline-none"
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

        {empty && (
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

        {!loading && !empty && (
          <>
            {!query && continueReading && <ContinueReadingRow books={continueReading} onOpen={openBook} />}

            <section>
              <div className="mb-5 flex items-baseline justify-between">
                <h2 className="font-ui text-[0.6875rem] font-medium uppercase tracking-[0.13em] text-ink-muted">
                  {query ? 'Results' : 'My books'}
                </h2>
                <span className="text-[0.6875rem] tabular-nums text-ink-faint">
                  {filtered.length} {filtered.length === 1 ? 'book' : 'books'}
                </span>
              </div>

              {noResults ? (
                <EmptyState
                  headline="Nothing on the shelf by that name."
                  body={`No book matches “${query}”. Try an author, a tag, or part of the title.`}
                  action={
                    <Button variant="secondary" onClick={() => setQuery('')}>
                      Clear search
                    </Button>
                  }
                />
              ) : (
                <motion.div
                  layout={!reduced}
                  className="grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 md:gap-x-7 lg:grid-cols-4 xl:grid-cols-5"
                >
                  <AnimatePresence mode="popLayout">
                    {filtered.map((book) => (
                      <motion.div
                        key={book.id}
                        layout={!reduced}
                        initial={reduced ? false : { opacity: 0, y: 14, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        // A removed book slides off the shelf rather than
                        // blinking out (spec §20).
                        exit={reduced ? { opacity: 0 } : { opacity: 0, x: -26, rotate: -5, scale: 0.94 }}
                        transition={maybe(settle, reduced)}
                      >
                        <BookCard book={book} onOpen={openBook} onMenu={openMenu} />
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </motion.div>
              )}
            </section>
          </>
        )}
      </div>

      {/* Import activity, bottom-left, out of the way of the shelf. */}
      <div className="pointer-events-none fixed bottom-20 left-6 z-40 flex flex-col gap-2 md:bottom-6 md:left-[228px]">
        <AnimatePresence>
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

      {menu && (
        <BookMenu
          anchor={menu}
          onClose={() => setMenu(null)}
          onOpen={openBook}
          onEdit={setEditing}
          onDelete={setDeleting}
        />
      )}

      <EditBookSheet book={editingBook} open={editing !== null} onClose={() => setEditing(null)} />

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
    </AppShell>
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
