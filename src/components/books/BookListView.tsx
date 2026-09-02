import { memo } from 'react'
import { Check, MoreHorizontal } from 'lucide-react'
import { BookCover } from './BookCover'
import { ProgressRule } from './ProgressRule'
import { startBookDrag } from '@/lib/dnd'
import { hueColor } from '@/lib/collections'
import type { BookSummary, Collection } from '@/types'

function shortDate(ts: number | null): string {
  if (!ts) return '—'
  const days = Math.floor((Date.now() - ts) / 86400000)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days}d ago`
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

/**
 * The library as a list.
 *
 * The view for someone with four hundred books, where covers have stopped
 * being how you find anything and the questions become "which of these have I
 * finished" and "when did I last touch this". So it is not a denser grid: it
 * shows the columns a grid cannot — progress as a number, the shelves a book is
 * filed on, when it was last opened — and it stays a list on a phone rather
 * than collapsing back into cards.
 *
 * Rows are `<button>`s in a list, not a `<table>`. Nothing here is tabular
 * data to be compared column by column; it is a set of books to be opened.
 */
export const BookListView = memo(function BookListView({
  books,
  collections,
  onOpen,
  onMenu,
}: {
  books: BookSummary[]
  collections: Collection[]
  onOpen: (id: string, from?: HTMLElement) => void
  onMenu: (id: string, anchor: HTMLElement) => void
}) {
  const byId = new Map(collections.map((c) => [c.id, c]))

  return (
    <ul className="divide-y divide-[var(--rule)] border-y border-[var(--rule)]">
      {books.map((book) => {
        const pct = Math.round(book.progress * 100)
        const filed = book.collectionIds.map((id) => byId.get(id)).filter(Boolean) as Collection[]

        return (
          <li key={book.id} className="group/row relative">
            <button
              draggable
              onDragStart={(e) => startBookDrag(e, book.id)}
              onClick={(e) => onOpen(book.id, e.currentTarget)}
              className="flex w-full items-center gap-4 py-2.5 pl-1 pr-12 text-left transition-colors duration-150 hover:bg-[var(--accent-wash)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
            >
              <BookCover
                bookId={book.id}
                title={book.title}
                author={book.author}
                cover={book.cover}
                pageCount={book.pageCount}
                flat
                className="w-[30px] shrink-0 rounded-[1px] shadow-[var(--shadow-sm)]"
              />

              <div className="min-w-0 flex-[3]">
                <div className="flex items-center gap-2">
                  <span className="truncate font-ui text-[0.8125rem] font-medium text-ink">{book.title}</span>
                  {book.finishedAt !== null && (
                    <Check size={13} strokeWidth={2.2} className="shrink-0 text-[var(--accent)]" aria-label="Finished" />
                  )}
                </div>
                <span className="truncate text-[0.75rem] text-ink-muted">
                  {book.author || 'Unknown author'}
                </span>
              </div>

              {/* The shelves this book is filed on, as colour rather than as
                  five more words competing with the title. */}
              <div className="hidden min-w-0 flex-[2] items-center gap-1.5 lg:flex">
                {filed.slice(0, 3).map((c) => (
                  <span
                    key={c.id}
                    className="flex min-w-0 items-center gap-1.5 rounded-full bg-[var(--surface-sunken)] py-0.5 pl-1.5 pr-2 text-[0.6875rem] text-ink-muted"
                  >
                    <span
                      aria-hidden
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ background: hueColor(c.hue) }}
                    />
                    <span className="truncate">{c.name}</span>
                  </span>
                ))}
                {filed.length > 3 && (
                  <span className="text-[0.6875rem] text-ink-faint">+{filed.length - 3}</span>
                )}
              </div>

              <div className="hidden w-[110px] shrink-0 sm:block">
                <ProgressRule progress={book.progress} />
                <span className="mt-1 block text-[0.6875rem] tabular-nums text-ink-faint">
                  {book.progress > 0 ? `${pct}% · p.${book.currentPage}` : `${book.pageCount} pages`}
                </span>
              </div>

              <span className="hidden w-[76px] shrink-0 text-right text-[0.6875rem] tabular-nums text-ink-faint md:block">
                {shortDate(book.lastOpenedAt)}
              </span>
            </button>

            {/* Outside the row button — a button inside a button is invalid and
                the browser will not nest the click targets. */}
            <button
              aria-label={`Options for ${book.title}`}
              onClick={(e) => onMenu(book.id, e.currentTarget)}
              className="absolute right-1 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-ink-faint opacity-0 transition-opacity duration-150 hover:bg-[var(--surface-sunken)] hover:text-ink focus-visible:opacity-100 group-hover/row:opacity-100"
            >
              <MoreHorizontal size={15} strokeWidth={1.8} />
            </button>
          </li>
        )
      })}
    </ul>
  )
})
