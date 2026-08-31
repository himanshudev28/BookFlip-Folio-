import { useLiveQuery } from 'dexie-react-hooks'
import { annotationsRepo } from '@/lib/db'
import type { Annotation, BookId } from '@/types'

export function usePageAnnotations(bookId: BookId | undefined, page: number): Annotation[] | undefined {
  return useLiveQuery(() => (bookId ? annotationsRepo.forPage(bookId, page) : []), [bookId, page])
}
