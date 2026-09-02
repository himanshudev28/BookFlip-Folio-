import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { NotebookPen, Pencil, Plus, Search, X } from 'lucide-react'
import { AppShell } from '@/components/ui/AppShell'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { NoteComposer } from '@/components/notes/NoteComposer'
import { useBooks } from '@/hooks/useBooks'
import { filterNotes, tagCounts, useNotes } from '@/hooks/useNotes'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { maybe, settle } from '@/lib/motion'
import { cn } from '@/lib/cn'
import type { Note } from '@/types'

/**
 * My Notes (spec §15).
 *
 * A knowledge area rather than a per-book appendix. The distinction matters:
 * highlights belong to the page they were drawn on and are read book by book,
 * but the reason to write something down is usually that it connects to
 * something else — so these are filed together, across books, and the book is
 * a citation on the note rather than a folder containing it.
 *
 * A note can have no book at all. That is not an edge case to be tolerated; it
 * is the case that makes this an area of its own instead of a second highlights
 * page.
 */
export function NotesPage() {
  const reduced = useReducedMotion()
  const notes = useNotes()
  const books = useBooks()

  const [query, setQuery] = useState('')
  const [bookFilter, setBookFilter] = useState<string>('all')
  const [tagFilter, setTagFilter] = useState<string | null>(null)
  const [composing, setComposing] = useState(false)
  const [editing, setEditing] = useState<Note | null>(null)

  const all = notes ?? []
  const tags = useMemo(() => tagCounts(all), [all])

  // Only books that actually carry a note are worth offering as a filter.
  const booksWithNotes = useMemo(() => {
    const ids = new Set(all.map((n) => n.bookId).filter(Boolean))
    return (books ?? []).filter((b) => ids.has(b.id))
  }, [books, all])

  const visible = useMemo(() => {
    let list = all
    if (bookFilter === 'loose') list = list.filter((n) => n.bookId === null)
    else if (bookFilter !== 'all') list = list.filter((n) => n.bookId === bookFilter)
    if (tagFilter) list = list.filter((n) => n.tags.includes(tagFilter))
    return filterNotes(list, query)
  }, [all, bookFilter, tagFilter, query])

  const loading = notes === undefined
  const empty = !loading && all.length === 0
  const hasLoose = all.some((n) => n.bookId === null)

  return (
    <AppShell>
      <div className="mx-auto max-w-[820px] px-6 pb-28 pt-6 md:px-10 md:pb-16 md:pt-14">
        <header className="mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <div>
            <h1 className="text-display leading-none">My Notes</h1>
            <p className="mt-2 text-[0.875rem] text-ink-muted">
              Ideas you have collected, from wherever they came.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            {!empty && (
              <div className="relative">
                <Search
                  size={15}
                  strokeWidth={1.7}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint"
                />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search your notes"
                  aria-label="Search your notes"
                  className="h-10 w-[170px] rounded-full border border-[var(--rule)] bg-[var(--surface)] pl-9 pr-8 text-[0.8125rem] text-ink placeholder:text-ink-faint transition-[width,border-color] duration-200 ease-[var(--ease-paper)] focus:w-[210px] focus:border-[var(--rule-strong)] focus:outline-none"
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
            )}

            <Button variant="primary" onClick={() => setComposing(true)}>
              <Plus size={16} strokeWidth={2} />
              New note
            </Button>
          </div>
        </header>

        {empty && (
          <EmptyState
            ornament={<NotebookPen size={26} strokeWidth={1.2} className="text-ink-faint" />}
            headline="Nothing written down yet."
            body="Notes live here rather than inside one book, so an idea from one can sit next to an idea from another. Write one from a passage while you read, or start with a blank page."
            action={
              <Button variant="primary" size="lg" onClick={() => setComposing(true)}>
                Write your first note
              </Button>
            }
          />
        )}

        {!loading && !empty && (
          <>
            <div className="mb-7 flex flex-wrap items-center gap-2">
              <Pill
                active={bookFilter === 'all' && !tagFilter}
                onClick={() => {
                  setBookFilter('all')
                  setTagFilter(null)
                }}
              >
                All
              </Pill>
              {booksWithNotes.map((b) => (
                <Pill
                  key={b.id}
                  active={bookFilter === b.id}
                  onClick={() => setBookFilter(bookFilter === b.id ? 'all' : b.id)}
                >
                  {b.title.length > 26 ? `${b.title.slice(0, 26)}…` : b.title}
                </Pill>
              ))}
              {hasLoose && (
                <Pill
                  active={bookFilter === 'loose'}
                  onClick={() => setBookFilter(bookFilter === 'loose' ? 'all' : 'loose')}
                >
                  No book
                </Pill>
              )}

              {tags.length > 0 && <span className="mx-1 h-4 w-px bg-[var(--rule)]" />}
              {tags.map(({ tag, count }) => (
                <Pill
                  key={tag}
                  active={tagFilter === tag}
                  onClick={() => setTagFilter(tagFilter === tag ? null : tag)}
                >
                  #{tag}
                  <span className="ml-1.5 tabular-nums opacity-60">{count}</span>
                </Pill>
              ))}
            </div>

            {visible.length === 0 ? (
              <EmptyState
                headline="Nothing here."
                body={query ? `No note matches “${query}”.` : 'No note matches those filters.'}
                action={
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setQuery('')
                      setBookFilter('all')
                      setTagFilter(null)
                    }}
                  >
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <div className="space-y-3">
                <AnimatePresence mode="popLayout">
                  {visible.map((note) => (
                    <motion.article
                      key={note.id}
                      layout={!reduced}
                      initial={reduced ? false : { opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={reduced ? { opacity: 0 } : { opacity: 0, x: -20, scale: 0.97 }}
                      transition={maybe(settle, reduced)}
                      className="group relative rounded-xl border border-[var(--rule)] bg-[var(--surface)] p-5 pr-12 transition-colors duration-200 hover:border-[var(--rule-strong)]"
                    >
                      {/* The card is not one big button: a note is prose, and
                          prose you cannot select with the mouse because the
                          paragraph is a control is a note you cannot quote. */}
                      <h2 className="font-display text-[1.25rem] leading-snug tracking-[-0.005em] text-ink">
                        {note.title}
                      </h2>

                      <Source note={note} />

                      {note.body && (
                        <p className="mt-3 whitespace-pre-wrap font-reader text-[0.9375rem] leading-[1.7] text-ink-secondary">
                          {note.body}
                        </p>
                      )}

                      {note.sourceText && (
                        <blockquote className="mt-4 border-l-2 border-[var(--rule-strong)] pl-4 font-reader text-[0.8125rem] italic leading-[1.65] text-ink-muted">
                          {note.sourceText}
                        </blockquote>
                      )}

                      {note.tags.length > 0 && (
                        <div className="mt-4 flex flex-wrap gap-1.5">
                          {note.tags.map((tag) => (
                            <button
                              key={tag}
                              onClick={() => setTagFilter(tagFilter === tag ? null : tag)}
                              className="rounded-full bg-[var(--surface-sunken)] px-2 py-0.5 text-[0.6875rem] text-ink-muted transition-colors hover:text-ink"
                            >
                              #{tag}
                            </button>
                          ))}
                        </div>
                      )}

                      <button
                        onClick={() => setEditing(note)}
                        aria-label={`Edit note: ${note.title}`}
                        className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full text-ink-faint opacity-0 transition-opacity duration-150 hover:bg-[var(--accent-wash)] hover:text-ink focus-visible:opacity-100 group-hover:opacity-100"
                      >
                        <Pencil size={14} strokeWidth={1.6} />
                      </button>
                    </motion.article>
                  ))}
                </AnimatePresence>
              </div>
            )}
          </>
        )}
      </div>

      <NoteComposer
        open={composing}
        books={books ?? []}
        onClose={() => setComposing(false)}
      />
      <NoteComposer
        open={editing !== null}
        note={editing ?? undefined}
        books={books ?? []}
        onClose={() => setEditing(null)}
      />
    </AppShell>
  )
}

/**
 * The citation line — "Atomic Habits · Page 42".
 *
 * Uses the title stored on the note rather than looking the book up, so a note
 * still says where it came from after the PDF has been removed. It only
 * becomes a link when the book is still there to open.
 */
function Source({ note }: { note: Note }) {
  if (!note.sourceTitle && note.bookId === null) return null

  const label = (
    <>
      {note.sourceTitle || 'A book you have since removed'}
      {note.pageNumber !== null && (
        <>
          <span className="mx-1.5">·</span>
          Page {note.pageNumber}
        </>
      )}
    </>
  )

  const className = 'mt-1.5 block text-[0.6875rem] uppercase tracking-[0.09em] text-ink-faint'

  if (!note.bookId) return <span className={className}>{label}</span>

  return (
    <Link
      to={`/read/${note.bookId}${note.pageNumber !== null ? `?page=${note.pageNumber}` : ''}`}
      className={cn(className, 'w-fit transition-colors hover:text-[var(--accent)]')}
    >
      {label}
    </Link>
  )
}

function Pill({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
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
