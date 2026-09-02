import { useLiveQuery } from 'dexie-react-hooks'
import { notesRepo } from '@/lib/db'
import type { BookId, Note } from '@/types'

// Re-exported so a component needs one import for "notes", not two.
export { filterNotes, parseTags, tagCounts } from '@/lib/notes'

export function useNotes(): Note[] | undefined {
  return useLiveQuery(() => notesRepo.listRecent(), [])
}

export function useBookNotes(bookId: BookId | undefined): Note[] {
  return useLiveQuery(() => (bookId ? notesRepo.forBook(bookId) : []), [bookId], [])
}

