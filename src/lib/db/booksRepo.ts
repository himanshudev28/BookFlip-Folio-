import { db, newId } from './schema'
import { orderBetween } from '@/lib/collections'
import type { Book, BookId, BookSummary } from '@/types'

/** Fields the upload pipeline supplies; everything else is derived here. */
export interface NewBookInput {
  title: string
  author: string
  fileBlob: Blob
  fileName: string
  pageCount: number
  cover: Blob | null
  description?: string
  category?: string
  tags?: string[]
  /** Filed straight onto a shelf, when the import happened on one. */
  collectionIds?: string[]
  /** Content fingerprint, computed during import; see lib/pdf/fingerprint.ts. */
  contentHash?: string
}

/**
 * Strips the PDF payload from a book record.
 *
 * List views must never hold `fileBlob` — a shelf of 40 books would otherwise
 * pin hundreds of megabytes in memory (spec §27, §28).
 */
function toSummary(book: Book): BookSummary {
  const { fileBlob: _fileBlob, ...summary } = book
  return summary
}

export const booksRepo = {
  async add(input: NewBookInput): Promise<BookId> {
    const now = Date.now()
    const book: Book = {
      id: newId(),
      title: input.title,
      author: input.author,
      description: input.description ?? '',
      cover: input.cover,
      fileBlob: input.fileBlob,
      fileName: input.fileName,
      fileSize: input.fileBlob.size,
      contentHash: input.contentHash,
      pageCount: input.pageCount,
      category: input.category ?? '',
      tags: input.tags ?? [],
      collectionIds: input.collectionIds ?? [],
      createdAt: now,
      updatedAt: now,
      lastOpenedAt: null,
      currentPage: 1,
      progress: 0,
      readingOffset: 0,
      finishedAt: null,
      // Seeded from the arrival time, so the reader's own order starts as the
      // order the books came in rather than as an arbitrary shuffle.
      shelfOrder: now,
    }
    await db.books.add(book)
    return book.id
  },

  /** Full record including the PDF bytes. Only the reader should call this. */
  get(id: BookId): Promise<Book | undefined> {
    return db.books.get(id)
  },

  async listSummaries(): Promise<BookSummary[]> {
    const books = await db.books.orderBy('createdAt').reverse().toArray()
    return books.map(toSummary)
  },

  async getSummary(id: BookId): Promise<BookSummary | undefined> {
    const book = await db.books.get(id)
    return book ? toSummary(book) : undefined
  },

  /**
   * Books in progress, most recently opened first (spec §5 Continue Reading).
   *
   * Finished books drop off by their `finishedAt` mark rather than by
   * `progress < 1`: a reference book closed on its last page is done, and the
   * old test kept offering it back forever because 0.997 is not 1.
   */
  async listContinueReading(limit = 8): Promise<BookSummary[]> {
    const books = await db.books
      .orderBy('lastOpenedAt')
      .reverse()
      .filter((b) => b.lastOpenedAt !== null && b.progress > 0 && b.finishedAt === null)
      .limit(limit)
      .toArray()
    return books.map(toSummary)
  },

  /** Metadata edits only — the original PDF is never rewritten (spec §19). */
  async updateMeta(
    id: BookId,
    patch: Partial<Pick<Book, 'title' | 'author' | 'description' | 'category' | 'tags' | 'cover'>>,
  ): Promise<void> {
    await db.books.update(id, { ...patch, updatedAt: Date.now() })
  },

  /**
   * Records reading position. Called on every page turn, so it is a single
   * indexed update and nothing more — the reader throttles the calls.
   *
   * `offset` is where on that page the reader was, which is the difference
   * between coming back to the page and coming back to the place. See
   * `Book.readingOffset`.
   *
   * Reaching the last page marks the book finished, once. Marking it again on
   * every subsequent write would keep resetting the date to "just now" for
   * anyone who leaves a finished book open, and the Journal would show them
   * finishing the same book every day.
   */
  async saveProgress(id: BookId, currentPage: number, pageCount: number, offset = 0): Promise<void> {
    const progress = pageCount > 0 ? Math.min(1, Math.max(0, currentPage / pageCount)) : 0
    const patch: Partial<Book> = {
      currentPage,
      progress,
      readingOffset: Math.max(-1, Math.min(1, offset)),
      lastOpenedAt: Date.now(),
    }
    if (pageCount > 0 && currentPage >= pageCount) {
      const existing = await db.books.get(id)
      if (existing && existing.finishedAt === null) patch.finishedAt = Date.now()
    }
    await db.books.update(id, patch)
  },

  /**
   * Marks a book read, or puts it back in progress.
   *
   * Unfinishing deliberately leaves `currentPage` alone: someone reopening a
   * book they had finished wants the place they stopped, not page one.
   */
  async setFinished(id: BookId, finished: boolean): Promise<void> {
    await db.books.update(id, { finishedAt: finished ? Date.now() : null, updatedAt: Date.now() })
  },

  /**
   * Writes the current on-screen order into `shelfOrder` for the whole library.
   *
   * Run when someone drags a book into place on a shelf that is not in their
   * own order — sorted by title, say. Their gesture means "arrange it like
   * this, starting from what I am looking at", and without this the move would
   * be computed against neighbours that have nothing to do with `shelfOrder`
   * and would land the book somewhere arbitrary.
   *
   * Spaced by 1000 so the moves after it have room to land between books
   * without ever needing to do this again.
   */
  async seedShelfOrder(idsInOrder: BookId[]): Promise<void> {
    await db.transaction('rw', db.books, async () => {
      await Promise.all(idsInOrder.map((id, i) => db.books.update(id, { shelfOrder: (i + 1) * 1000 })))
    })
  },

  /** Places a book between two others in the reader's own arrangement. */
  async reorder(id: BookId, before: BookId | null, after: BookId | null): Promise<void> {
    const [b, a] = await Promise.all([
      before ? db.books.get(before) : Promise.resolve(undefined),
      after ? db.books.get(after) : Promise.resolve(undefined),
    ])
    await db.books.update(id, { shelfOrder: orderBetween(b?.shelfOrder, a?.shelfOrder) })
  },

  async touch(id: BookId): Promise<void> {
    await db.books.update(id, { lastOpenedAt: Date.now() })
  },

  /**
   * Removes the book and everything attached to it, in one transaction, so a
   * failure can never leave orphaned highlights pointing at a missing book.
   */
  /**
   * Removing a book removes everything that belonged to it.
   *
   * Every table keyed by `bookId` has to be listed here, and each new one is a
   * chance to forget: annotations were added in v2 and never cleaned up, so
   * deleting a book left its ink behind forever — invisible, unreachable, and
   * still occupying the reader's storage quota.
   *
   * `notes` is the one deliberate exception, and it is not an oversight. A
   * highlight is a mark on a page and cannot outlive the page; a note is the
   * reader's own thinking, filed in its own area beside notes from other books,
   * and deleting a PDF is not a request to burn what they wrote about it. Each
   * note carries `sourceTitle`, so it stays readable once the book is gone.
   */
  async remove(id: BookId): Promise<void> {
    await db.transaction(
      'rw',
      [db.books, db.highlights, db.bookmarks, db.annotations, db.readingDays, db.notes],
      async () => {
        await db.highlights.where('bookId').equals(id).delete()
        await db.bookmarks.where('bookId').equals(id).delete()
        await db.annotations.where('bookId').equals(id).delete()
        await db.readingDays.where('bookId').equals(id).delete()
        // Notes are kept, but cut loose: the citation stays readable because it
        // was copied onto the note, while the id — which now points at a book
        // that cannot be opened — is cleared, so the note stops offering a link
        // to nowhere.
        await db.notes
          .where('bookId')
          .equals(id)
          .modify((note) => {
            note.bookId = null
          })
        await db.books.delete(id)
      },
    )
  },

  /**
   * Same completeness requirement as `remove`, for the whole library — and the
   * shelves go with it. Collections left behind after "remove everything" are
   * empty furniture the reader has to clear away a second time.
   */
  async clearAll(): Promise<void> {
    // The array form, not six positional arguments: Dexie's varargs overloads
    // stop at five tables and quietly stop type-checking past that.
    await db.transaction(
      'rw',
      [db.books, db.highlights, db.bookmarks, db.annotations, db.readingDays, db.collections, db.notes],
      async () => {
        await db.highlights.clear()
        await db.bookmarks.clear()
        await db.annotations.clear()
        await db.readingDays.clear()
        await db.collections.clear()
        await db.notes.clear()
        await db.books.clear()
      },
    )
  },

  count(): Promise<number> {
    return db.books.count()
  },
}
