import Dexie, { type EntityTable } from 'dexie'
import type { Annotation, Book, Bookmark, Highlight, ReadingDay, Settings, StoredAsset } from '@/types'

/**
 * Folio's local database.
 *
 * Everything the user owns lives here and nowhere else — the PDF bytes
 * included (spec §7, §36). Nothing in this file may ever be sent to a server.
 *
 * Index notes:
 *  - `lastOpenedAt` powers Continue Reading, `createdAt` powers the shelf.
 *  - `[bookId+pageNumber]` is the hot path for the reader: fetching the
 *    highlights and bookmarks for the page about to be shown.
 *  - `fileBlob` is deliberately NOT indexed; it is the payload, not a key.
 *  - `assets` holds binaries that are not books: today, a custom backdrop.
 *
 * Migrations: bump the version and add a `.upgrade()` — never mutate v1 in
 * place, because real users already have data on their device.
 */
export class FolioDB extends Dexie {
  books!: EntityTable<Book, 'id'>
  highlights!: EntityTable<Highlight, 'id'>
  bookmarks!: EntityTable<Bookmark, 'id'>
  settings!: EntityTable<Settings, 'id'>
  annotations!: EntityTable<Annotation, 'id'>
  assets!: EntityTable<StoredAsset, 'id'>
  readingDays!: EntityTable<ReadingDay, 'id'>

  constructor() {
    super('folio')

    this.version(1).stores({
      books: 'id, title, author, category, createdAt, updatedAt, lastOpenedAt, progress, *tags',
      highlights: 'id, bookId, pageNumber, color, createdAt, [bookId+pageNumber]',
      bookmarks: 'id, bookId, pageNumber, createdAt, [bookId+pageNumber]',
      settings: 'id',
    })

    // v2 — freehand ink. Only the new table is declared; Dexie carries the
    // existing stores forward untouched, so nobody's library is disturbed.
    this.version(2).stores({
      annotations: 'id, bookId, pageNumber, createdAt, [bookId+pageNumber]',
    })

    // v3 — reader-supplied backdrop images. `blob` is the payload and is not
    // indexed, for the same reason `fileBlob` on a book is not.
    this.version(3).stores({
      assets: 'id, createdAt',
    })

    // v4 — the reading journal. Indexed on `date` so a month can be read
    // without scanning a lifetime, and on `[bookId+date]` for one book's run.
    this.version(4).stores({
      readingDays: 'id, bookId, date, [bookId+date]',
    })
  }
}

export const db = new FolioDB()

/** Short, sortable, collision-resistant enough for a single-device library. */
export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}
