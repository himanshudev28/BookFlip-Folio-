import { db } from './schema'
import { localDay } from '@/lib/reading/stats'
import type { ReadingDay } from '@/types'

/**
 * The reading journal's store.
 *
 * Writes are accumulating puts against one row per book per day, which is what
 * lets the clock flush little and often without the table growing: a two-hour
 * sitting is a dozen updates to a single row, not a dozen rows.
 */
export const readingRepo = {
  /**
   * Adds time and page turns to today's row for a book.
   *
   * A read-modify-write inside a transaction. Without the transaction two
   * flushes landing together — the interval tick and the one forced by the tab
   * being hidden — would each read the same total and the later would erase the
   * earlier's minutes.
   */
  async record(
    bookId: string,
    seconds: number,
    pagesTurned: number,
    page?: number,
    at = new Date(),
  ): Promise<void> {
    if (seconds <= 0 && pagesTurned <= 0) return
    const date = localDay(at)
    const id = `${bookId}:${date}`

    await db.transaction('rw', db.readingDays, async () => {
      const existing = await db.readingDays.get(id)
      // The span, widened by every page seen today. Widened rather than
      // overwritten, so flipping back to check something earlier extends the
      // range instead of rewriting the day as though it ended there.
      const seen = typeof page === 'number' && page > 0 ? page : null
      const first = existing?.firstPage ?? null
      const last = existing?.lastPage ?? null

      await db.readingDays.put({
        id,
        bookId,
        date,
        seconds: (existing?.seconds ?? 0) + Math.max(0, Math.round(seconds)),
        pagesTurned: (existing?.pagesTurned ?? 0) + Math.max(0, pagesTurned),
        firstPage: seen === null ? first : first === null ? seen : Math.min(first, seen),
        lastPage: seen === null ? last : last === null ? seen : Math.max(last, seen),
      })
    })
  },

  /** The most recent day this book was read, or null if it never was. */
  async lastDay(bookId: string): Promise<ReadingDay | null> {
    const days = await readingRepo.forBook(bookId)
    for (let i = days.length - 1; i >= 0; i--) {
      if (days[i].seconds > 0 || days[i].pagesTurned > 0) return days[i]
    }
    return null
  },

  /** Every day on record, oldest first. */
  async all(): Promise<ReadingDay[]> {
    return db.readingDays.orderBy('date').toArray()
  },

  /** One book's days, oldest first. */
  async forBook(bookId: string): Promise<ReadingDay[]> {
    const days = await db.readingDays.where('bookId').equals(bookId).toArray()
    return days.sort((a, b) => a.date.localeCompare(b.date))
  },

  /** Drops a book's journal. Called when the book itself is removed. */
  async removeBook(bookId: string): Promise<void> {
    await db.readingDays.where('bookId').equals(bookId).delete()
  },

  async clear(): Promise<void> {
    await db.readingDays.clear()
  },
}
