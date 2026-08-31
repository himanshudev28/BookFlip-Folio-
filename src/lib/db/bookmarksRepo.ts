import { db, newId } from './schema'
import type { BookId, Bookmark } from '@/types'

export const bookmarksRepo = {
  async add(bookId: BookId, pageNumber: number, label = ''): Promise<string> {
    const bookmark: Bookmark = { id: newId(), bookId, pageNumber, label, createdAt: Date.now() }
    await db.bookmarks.add(bookmark)
    return bookmark.id
  },

  /** Bookmarking is a toggle in the UI; this keeps that logic in one place. */
  async toggle(bookId: BookId, pageNumber: number): Promise<boolean> {
    const existing = await db.bookmarks.where('[bookId+pageNumber]').equals([bookId, pageNumber]).first()
    if (existing) {
      await db.bookmarks.delete(existing.id)
      return false
    }
    await bookmarksRepo.add(bookId, pageNumber)
    return true
  },

  async isBookmarked(bookId: BookId, pageNumber: number): Promise<boolean> {
    const hit = await db.bookmarks.where('[bookId+pageNumber]').equals([bookId, pageNumber]).first()
    return hit !== undefined
  },

  forBook(bookId: BookId): Promise<Bookmark[]> {
    return db.bookmarks.where('bookId').equals(bookId).sortBy('pageNumber')
  },

  listRecent(): Promise<Bookmark[]> {
    return db.bookmarks.orderBy('createdAt').reverse().toArray()
  },

  async setLabel(id: string, label: string): Promise<void> {
    await db.bookmarks.update(id, { label })
  },

  async remove(id: string): Promise<void> {
    await db.bookmarks.delete(id)
  },

  count(): Promise<number> {
    return db.bookmarks.count()
  },
}
