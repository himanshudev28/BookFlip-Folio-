import { motion } from 'motion/react'
import { BookCover } from './BookCover'
import { ProgressRule } from './ProgressRule'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { lift, maybe } from '@/lib/motion'
import type { BookSummary } from '@/types'

/** "3 hours ago", "yesterday", "last Tuesday" — never a raw timestamp. */
function relativeTime(ts: number | null): string {
  if (!ts) return ''
  const diff = Date.now() - ts
  const mins = Math.round(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.round(hours / 24)
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days} days ago`
  if (days < 30) return `${Math.round(days / 7)}w ago`
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function ContinueReadingRow({
  books,
  onOpen,
}: {
  books: BookSummary[]
  onOpen: (id: string, from?: HTMLElement) => void
}) {
  const reduced = useReducedMotion()
  if (books.length === 0) return null

  return (
    <section className="mb-14">
      <h2 className="mb-4 font-ui text-[0.6875rem] font-medium uppercase tracking-[0.13em] text-ink-muted">
        Continue reading
      </h2>

      {/* Horizontal rail. Scroll-snap so a flick lands on a book, not between two. */}
      <div className="-mx-6 flex snap-x snap-mandatory gap-4 overflow-x-auto px-6 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:-mx-10 md:px-10">
        {books.map((book) => (
          <motion.button
            key={book.id}
            onClick={(e) => onOpen(book.id, e.currentTarget)}
            whileHover={reduced ? undefined : { y: -3 }}
            transition={maybe(lift, reduced)}
            className="group flex w-[280px] shrink-0 snap-start items-center gap-4 rounded-xl border border-[var(--rule)] bg-[var(--surface)] p-3 text-left transition-colors duration-200 hover:border-[var(--rule-strong)]"
          >
            <BookCover
              bookId={book.id}
              title={book.title}
              author={book.author}
              cover={book.cover}
              pageCount={book.pageCount}
              className="w-[54px] shrink-0 shadow-[var(--shadow-book)]"
            />
            <div className="min-w-0 flex-1">
              <h3 className="truncate font-ui text-[0.8125rem] font-medium leading-snug text-ink">
                {book.title}
              </h3>
              <p className="mt-0.5 truncate text-[0.75rem] text-ink-muted">
                {book.author || 'Unknown author'}
              </p>
              <ProgressRule progress={book.progress} className="mt-2.5" />
              <p className="mt-1.5 text-[0.6875rem] tabular-nums text-ink-faint">
                {Math.round(book.progress * 100)}% · p.{book.currentPage}
                <span className="mx-1.5 text-[var(--rule-strong)]">·</span>
                {relativeTime(book.lastOpenedAt)}
              </p>
            </div>
          </motion.button>
        ))}
      </div>
    </section>
  )
}
