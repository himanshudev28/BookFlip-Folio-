import { useLiveQuery } from 'dexie-react-hooks'
import { booksRepo } from '@/lib/db'
import type { BookId, BookSummary } from '@/types'

/**
 * Live shelf. `useLiveQuery` re-runs whenever the books table changes, so an
 * upload or a deletion reflows the shelf with no manual invalidation.
 *
 * Summaries only — the PDF payloads never reach React (spec §28).
 */
export function useBooks(): BookSummary[] | undefined {
  return useLiveQuery(() => booksRepo.listSummaries(), [])
}

export function useContinueReading(limit = 8): BookSummary[] | undefined {
  return useLiveQuery(() => booksRepo.listContinueReading(limit), [limit])
}

export function useBookSummary(id: BookId | undefined): BookSummary | undefined {
  return useLiveQuery(() => (id ? booksRepo.getSummary(id) : undefined), [id])
}

/** Case-insensitive match across title, author, category and tags (spec §5). */
export function filterBooks(books: BookSummary[], query: string): BookSummary[] {
  const q = query.trim().toLowerCase()
  if (!q) return books
  return books.filter((b) =>
    [b.title, b.author, b.category, ...b.tags].some((field) => field.toLowerCase().includes(q)),
  )
}
