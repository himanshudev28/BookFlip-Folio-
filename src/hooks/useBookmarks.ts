import { useLiveQuery } from 'dexie-react-hooks'
import { bookmarksRepo } from '@/lib/db'
import type { BookId, Bookmark } from '@/types'

export function useBookmarks(): Bookmark[] | undefined {
  return useLiveQuery(() => bookmarksRepo.listRecent(), [])
}

export function useBookBookmarks(bookId: BookId | undefined): Bookmark[] | undefined {
  return useLiveQuery(() => (bookId ? bookmarksRepo.forBook(bookId) : []), [bookId])
}
