import { db, newId } from './schema'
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
      pageCount: input.pageCount,
      category: input.category ?? '',
      tags: input.tags ?? [],
      createdAt: now,
      updatedAt: now,
      lastOpenedAt: null,
      currentPage: 1,
      progress: 0,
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

  /** Books with progress, most recently opened first (spec §5 Continue Reading). */
  async listContinueReading(limit = 8): Promise<BookSummary[]> {
    const books = await db.books
      .orderBy('lastOpenedAt')
      .reverse()
      .filter((b) => b.lastOpenedAt !== null && b.progress > 0 && b.progress < 1)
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
   */
  async saveProgress(id: BookId, currentPage: number, pageCount: number): Promise<void> {
    const progress = pageCount > 0 ? Math.min(1, Math.max(0, currentPage / pageCount)) : 0
    await db.books.update(id, { currentPage, progress, lastOpenedAt: Date.now() })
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
   */
  async remove(id: BookId): Promise<void> {
    await db.transaction('rw', db.books, db.highlights, db.bookmarks, db.annotations, db.readingDays, async () => {
      await db.highlights.where('bookId').equals(id).delete()
      await db.bookmarks.where('bookId').equals(id).delete()
      await db.annotations.where('bookId').equals(id).delete()
      await db.readingDays.where('bookId').equals(id).delete()
      await db.books.delete(id)
    })
  },

  /** Same completeness requirement as `remove`, for the whole library. */
  async clearAll(): Promise<void> {
    await db.transaction('rw', db.books, db.highlights, db.bookmarks, db.annotations, db.readingDays, async () => {
      await db.highlights.clear()
      await db.bookmarks.clear()
      await db.annotations.clear()
      await db.readingDays.clear()
      await db.books.clear()
    })
  },

  count(): Promise<number> {
    return db.books.count()
  },
}
