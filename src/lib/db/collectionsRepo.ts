import { db, newId } from './schema'
import type { Book, BookId, Collection } from '@/types'
import { COLLECTION_HUES, orderBetween } from '@/lib/collections'

/**
 * The reader's own shelves.
 *
 * Membership lives on the book (`Book.collectionIds`), not here — see the note
 * on that field. So everything in this file that changes membership is a write
 * to `books`, and the two tables are only ever touched together inside a
 * transaction, because a collection deleted while its id is still on twenty
 * books is a shelf that half exists.
 */
export const collectionsRepo = {
  list(): Promise<Collection[]> {
    return db.collections.orderBy('order').toArray()
  },

  get(id: string): Promise<Collection | undefined> {
    return db.collections.get(id)
  },

  async create(name: string): Promise<string> {
    const trimmed = name.trim()
    if (!trimmed) throw new Error('A collection needs a name.')

    const existing = await db.collections.orderBy('order').toArray()
    // A second "Programming" is almost always a mistake — a repeated tap, or
    // the reader not spotting the shelf they already have. Return the one they
    // already own rather than creating a twin they now have to tell apart.
    const duplicate = existing.find((c) => c.name.toLowerCase() === trimmed.toLowerCase())
    if (duplicate) return duplicate.id

    const now = Date.now()
    const collection: Collection = {
      id: newId(),
      name: trimmed,
      // Walk the palette rather than picking at random, so a reader building a
      // few shelves in a row gets a set of distinct colours instead of three
      // burgundies and a coincidence.
      hue: existing.length % COLLECTION_HUES.length,
      order: orderBetween(existing[existing.length - 1]?.order, undefined),
      createdAt: now,
      updatedAt: now,
    }
    await db.collections.add(collection)
    return collection.id
  },

  async rename(id: string, name: string): Promise<void> {
    const trimmed = name.trim()
    if (!trimmed) return
    await db.collections.update(id, { name: trimmed, updatedAt: Date.now() })
  },

  async setHue(id: string, hue: number): Promise<void> {
    await db.collections.update(id, { hue, updatedAt: Date.now() })
  },

  /**
   * Removes the shelf, not the books on it.
   *
   * The id is stripped from every book in the same transaction. Leaving it
   * behind would be invisible — a dangling id matches no collection and so
   * shows up nowhere — right up until a new collection happened to reuse it.
   */
  async remove(id: string): Promise<void> {
    await db.transaction('rw', db.collections, db.books, async () => {
      await db.collections.delete(id)
      await db.books
        .where('collectionIds')
        .equals(id)
        .modify((book: Book) => {
          book.collectionIds = book.collectionIds.filter((c) => c !== id)
          book.updatedAt = Date.now()
        })
    })
  },

  /** Drops `id` into the gap between the collections either side of it. */
  async reorder(id: string, before: string | null, after: string | null): Promise<void> {
    const [b, a] = await Promise.all([
      before ? db.collections.get(before) : Promise.resolve(undefined),
      after ? db.collections.get(after) : Promise.resolve(undefined),
    ])
    await db.collections.update(id, { order: orderBetween(b?.order, a?.order), updatedAt: Date.now() })
  },

  /* --- membership ------------------------------------------------------- */

  async addBook(bookId: BookId, collectionId: string): Promise<void> {
    await db.books
      .where('id')
      .equals(bookId)
      .modify((book: Book) => {
        if (book.collectionIds.includes(collectionId)) return
        book.collectionIds = [...book.collectionIds, collectionId]
        book.updatedAt = Date.now()
      })
  },

  async removeBook(bookId: BookId, collectionId: string): Promise<void> {
    await db.books
      .where('id')
      .equals(bookId)
      .modify((book: Book) => {
        if (!book.collectionIds.includes(collectionId)) return
        book.collectionIds = book.collectionIds.filter((c) => c !== collectionId)
        book.updatedAt = Date.now()
      })
  },

  /** Returns the membership afterwards, so a caller can say what it did. */
  async toggleBook(bookId: BookId, collectionId: string): Promise<boolean> {
    const book = await db.books.get(bookId)
    if (!book) return false
    const inside = book.collectionIds.includes(collectionId)
    if (inside) await collectionsRepo.removeBook(bookId, collectionId)
    else await collectionsRepo.addBook(bookId, collectionId)
    return !inside
  },

  /** Replaces a book's whole filing in one write. Used by the picker sheet. */
  async setBookCollections(bookId: BookId, collectionIds: string[]): Promise<void> {
    await db.books.update(bookId, { collectionIds: [...new Set(collectionIds)], updatedAt: Date.now() })
  },
}
