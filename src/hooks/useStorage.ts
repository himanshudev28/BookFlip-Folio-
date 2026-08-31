import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'
import { getStorageReport, type StorageReport } from '@/lib/storage/estimate'

/**
 * Recomputes whenever the books table changes, so adding or removing a book
 * updates the Storage panel without a manual refresh.
 */
export function useStorage(): StorageReport | undefined {
  return useLiveQuery(async () => {
    await db.books.count() // establishes the dependency Dexie observes
    return getStorageReport()
  }, [])
}
