import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { NotebookPen, Trash2 } from 'lucide-react'
import { AppShell } from '@/components/ui/AppShell'
import { EmptyState } from '@/components/ui/EmptyState'
import { Button } from '@/components/ui/Button'
import { NoteComposer, type NoteSeed } from '@/components/notes/NoteComposer'
import { useHighlights } from '@/hooks/useHighlights'
import { useBooks } from '@/hooks/useBooks'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { highlightsRepo } from '@/lib/db'
import { HIGHLIGHT_SWATCH } from '@/lib/highlights/anchor'
import { maybe, settle } from '@/lib/motion'
import { cn } from '@/lib/cn'
import type { HighlightColor } from '@/types'

const COLORS: HighlightColor[] = ['yellow', 'green', 'blue', 'pink']

/**
 * What stayed with you (spec §15).
 *
 * Presented as reading notes — the passage set in the reader's serif at
 * near-reading size, its source in small caps beneath — rather than as rows in
 * a table. The passage is the content; everything else is an annotation on it.
 */
export function HighlightsPage() {
  const navigate = useNavigate()
  const reduced = useReducedMotion()
  const highlights = useHighlights()
  const books = useBooks()

  const [bookFilter, setBookFilter] = useState<string>('all')
  const [colorFilter, setColorFilter] = useState<HighlightColor | 'all'>('all')
  const [noteSeed, setNoteSeed] = useState<NoteSeed | null>(null)

  const bookTitles = useMemo(() => new Map(books?.map((b) => [b.id, b]) ?? []), [books])

  const filtered = useMemo(() => {
    if (!highlights) return []
    return highlights.filter(
      (h) =>
        (bookFilter === 'all' || h.bookId === bookFilter) &&
        (colorFilter === 'all' || h.color === colorFilter),
    )
  }, [highlights, bookFilter, colorFilter])

  const loading = highlights === undefined
  const empty = !loading && highlights.length === 0

  // Only books that actually have highlights are worth offering as a filter.
  const booksWithHighlights = useMemo(() => {
    const ids = new Set(highlights?.map((h) => h.bookId))
    return (books ?? []).filter((b) => ids.has(b.id))
  }, [books, highlights])

  return (
    <AppShell>
      <div className="mx-auto max-w-[820px] px-6 pb-28 pt-6 md:px-10 md:pb-16 md:pt-14">
        <header className="mb-8">
          <h1 className="text-display leading-none">Highlights</h1>
          <p className="mt-2 text-[0.875rem] text-ink-muted">What stayed with you.</p>
        </header>

        {empty && (
          <EmptyState
            headline="Nothing underlined yet."
            body="Select a passage while you read and it will keep itself here, with the book and page it came from."
            action={
              <Button variant="secondary" onClick={() => navigate('/library')}>
                Back to your shelf
              </Button>
            }
          />
        )}

        {!loading && !empty && (
          <>
            <div className="mb-7 flex flex-wrap items-center gap-2">
              <FilterPill active={bookFilter === 'all' && colorFilter === 'all'} onClick={() => { setBookFilter('all'); setColorFilter('all') }}>
                All
              </FilterPill>
              {booksWithHighlights.map((b) => (
                <FilterPill key={b.id} active={bookFilter === b.id} onClick={() => setBookFilter(bookFilter === b.id ? 'all' : b.id)}>
                  {b.title.length > 26 ? `${b.title.slice(0, 26)}…` : b.title}
                </FilterPill>
              ))}
              <span className="mx-1 h-4 w-px bg-[var(--rule)]" />
              {COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => setColorFilter(colorFilter === c ? 'all' : c)}
                  aria-label={`Filter ${c} highlights`}
                  aria-pressed={colorFilter === c}
                  className={cn(
                    'grid h-7 w-7 place-items-center rounded-full transition-all duration-150',
                    colorFilter === c ? 'ring-2 ring-[var(--ink)] ring-offset-2 ring-offset-[var(--ground)]' : 'hover:scale-110',
                  )}
                >
                  <span className="h-3.5 w-3.5 rounded-full ring-1 ring-inset ring-black/15" style={{ background: HIGHLIGHT_SWATCH[c] }} />
                </button>
              ))}
            </div>

            {filtered.length === 0 ? (
              <EmptyState headline="Nothing here." body="No highlight matches those filters." />
            ) : (
              <div className="space-y-3">
                <AnimatePresence mode="popLayout">
                  {filtered.map((h) => {
                    const book = bookTitles.get(h.bookId)
                    return (
                      <motion.article
                        key={h.id}
                        layout={!reduced}
                        initial={reduced ? false : { opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={reduced ? { opacity: 0 } : { opacity: 0, x: -20, scale: 0.97 }}
                        transition={maybe(settle, reduced)}
                        className="group relative rounded-xl border border-[var(--rule)] bg-[var(--surface)] p-5 transition-colors duration-200 hover:border-[var(--rule-strong)]"
                      >
                        <button
                          onClick={() => navigate(`/read/${h.bookId}?page=${h.pageNumber}`)}
                          className="block w-full text-left"
                        >
                          <p
                            className="border-l-2 pl-4 font-reader text-[0.9375rem] leading-[1.7] text-ink"
                            style={{ borderColor: HIGHLIGHT_SWATCH[h.color] }}
                          >
                            {h.text}
                          </p>

                          {h.note && (
                            <p className="mt-3 pl-4 text-[0.8125rem] italic leading-relaxed text-ink-secondary">
                              {h.note}
                            </p>
                          )}

                          <p className="mt-3.5 pl-4 text-[0.6875rem] uppercase tracking-[0.09em] text-ink-faint">
                            {book?.title ?? 'Removed book'}
                            <span className="mx-1.5">·</span>
                            page {h.pageNumber}
                          </p>
                        </button>

                        <div className="absolute right-3 top-3 flex items-center gap-0.5 opacity-0 transition-opacity duration-150 focus-within:opacity-100 group-hover:opacity-100">
                          {/* Reviewing highlights is where a passage most often
                              turns into a thought worth keeping, so the way out
                              to My Notes belongs here rather than only in the
                              reader. The passage travels with it as the quote. */}
                          <button
                            onClick={() =>
                              setNoteSeed({
                                bookId: h.bookId,
                                pageNumber: h.pageNumber,
                                sourceTitle: book?.title ?? '',
                                sourceText: h.text,
                                body: h.note,
                              })
                            }
                            aria-label="Keep this in My Notes"
                            title="Keep this in My Notes"
                            className="grid h-8 w-8 place-items-center rounded-full text-ink-faint transition-colors hover:bg-[var(--accent-wash)] hover:text-ink"
                          >
                            <NotebookPen size={14} strokeWidth={1.6} />
                          </button>
                          <button
                            onClick={() => void highlightsRepo.remove(h.id)}
                            aria-label="Delete highlight"
                            className="grid h-8 w-8 place-items-center rounded-full text-ink-faint transition-colors hover:bg-[var(--accent-wash)] hover:text-ink"
                          >
                            <Trash2 size={14} strokeWidth={1.6} />
                          </button>
                        </div>
                      </motion.article>
                    )
                  })}
                </AnimatePresence>
              </div>
            )}
          </>
        )}
      </div>

      <NoteComposer
        open={noteSeed !== null}
        seed={noteSeed ?? undefined}
        books={books ?? []}
        onClose={() => setNoteSeed(null)}
      />
    </AppShell>
  )
}

function FilterPill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'rounded-full border px-3 py-1 text-[0.75rem] transition-colors duration-150',
        active
          ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ground)]'
          : 'border-[var(--rule)] text-ink-muted hover:border-[var(--rule-strong)] hover:text-ink',
      )}
    >
      {children}
    </button>
  )
}
