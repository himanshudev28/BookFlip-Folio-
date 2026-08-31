import { useLiveQuery } from 'dexie-react-hooks'
import { highlightsRepo } from '@/lib/db'
import type { BookId, Highlight } from '@/types'

export function useHighlights(): Highlight[] | undefined {
  return useLiveQuery(() => highlightsRepo.listRecent(), [])
}

export function useBookHighlights(bookId: BookId | undefined): Highlight[] | undefined {
  return useLiveQuery(() => (bookId ? highlightsRepo.forBook(bookId) : []), [bookId])
}

export function usePageHighlights(bookId: BookId | undefined, page: number): Highlight[] | undefined {
  return useLiveQuery(() => (bookId ? highlightsRepo.forPage(bookId, page) : []), [bookId, page])
}
