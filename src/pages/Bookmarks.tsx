import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Trash2 } from 'lucide-react'
import { AppShell } from '@/components/ui/AppShell'
import { EmptyState } from '@/components/ui/EmptyState'
import { Button } from '@/components/ui/Button'
import { BookCover } from '@/components/books/BookCover'
import { useBookmarks } from '@/hooks/useBookmarks'
import { useBooks } from '@/hooks/useBooks'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { bookmarksRepo } from '@/lib/db'
import { maybe, settle } from '@/lib/motion'
import type { BookSummary, Bookmark } from '@/types'

/**
 * Saved pages (spec §16), grouped by book.
 *
 * Grouping matters: bookmarks are almost always consulted as "where was I in
 * *this* book", and a flat reverse-chronological list interleaves three books
 * into noise.
 */
export function BookmarksPage() {
  const navigate = useNavigate()
  const reduced = useReducedMotion()
  const bookmarks = useBookmarks()
  const books = useBooks()

  const grouped = useMemo(() => {
    if (!bookmarks || !books) return []
    const byId = new Map(books.map((b) => [b.id, b]))
    const groups = new Map<string, { book: BookSummary; marks: Bookmark[] }>()

    for (const mark of bookmarks) {
      const book = byId.get(mark.bookId)
      if (!book) continue // book removed; its bookmarks went with it
      const group = groups.get(mark.bookId) ?? { book, marks: [] }
      group.marks.push(mark)
      groups.set(mark.bookId, group)
    }
    for (const g of groups.values()) g.marks.sort((a, b) => a.pageNumber - b.pageNumber)
    return [...groups.values()]
  }, [bookmarks, books])

  const loading = bookmarks === undefined || books === undefined
  const empty = !loading && grouped.length === 0

  return (
    <AppShell>
      <div className="mx-auto max-w-[820px] px-6 pb-28 pt-10 md:px-10 md:pb-16 md:pt-14">
        <header className="mb-9">
          <h1 className="text-display leading-none">Bookmarks</h1>
          <p className="mt-2 text-[0.875rem] text-ink-muted">Pages you folded down.</p>
        </header>

        {empty && (
          <EmptyState
            headline="Save a page when something makes you stop."
            body="Press B while reading, or tap the ribbon in the toolbar. Every page you keep will be waiting here."
            action={
              <Button variant="secondary" onClick={() => navigate('/library')}>
                Back to your shelf
              </Button>
            }
          />
        )}

        {!loading && !empty && (
          <div className="space-y-10">
            {grouped.map(({ book, marks }) => (
              <section key={book.id}>
                <div className="mb-4 flex items-center gap-3">
                  <BookCover
                    title={book.title}
                    author={book.author}
                    cover={book.cover}
                    pageCount={book.pageCount}
                    className="w-[34px] shrink-0 shadow-[var(--shadow-book)]"
                  />
                  <div className="min-w-0">
                    <h2 className="truncate font-ui text-[0.875rem] font-medium text-ink">{book.title}</h2>
                    <p className="text-[0.6875rem] text-ink-faint">
                      {marks.length} {marks.length === 1 ? 'page' : 'pages'} saved
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <AnimatePresence mode="popLayout">
                    {marks.map((mark) => (
                      <motion.div
                        key={mark.id}
                        layout={!reduced}
                        initial={reduced ? false : { opacity: 0, scale: 0.92 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: -6 }}
                        transition={maybe(settle, reduced)}
                        className="group relative"
                      >
                        <button
                          onClick={() => navigate(`/read/${book.id}?page=${mark.pageNumber}`)}
                          className="relative flex h-[74px] w-[58px] flex-col items-center justify-end overflow-hidden rounded-sm border border-[var(--rule)] bg-[var(--paper)] pb-2 transition-all duration-200 hover:-translate-y-1 hover:shadow-[var(--shadow-lift)]"
                        >
                          {/* The folded corner that marks the page. */}
                          <span
                            aria-hidden
                            className="absolute right-0 top-0 h-0 w-0"
                            style={{
                              borderLeft: '14px solid transparent',
                              borderTop: '14px solid var(--accent)',
                            }}
                          />
                          <span className="text-[0.8125rem] font-medium tabular-nums text-ink">
                            {mark.pageNumber}
                          </span>
                        </button>

                        <button
                          onClick={() => void bookmarksRepo.remove(mark.id)}
                          aria-label={`Remove bookmark on page ${mark.pageNumber}`}
                          className="absolute -right-1.5 -top-1.5 grid h-6 w-6 place-items-center rounded-full border border-[var(--rule)] bg-[var(--surface-raised)] text-ink-faint opacity-0 shadow-[var(--shadow-sm)] transition-opacity duration-150 hover:text-ink focus-visible:opacity-100 group-hover:opacity-100"
                        >
                          <Trash2 size={11} strokeWidth={1.8} />
                        </button>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  )
}
