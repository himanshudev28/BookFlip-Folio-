import Dexie, { type EntityTable } from 'dexie'
import type {
  Annotation,
  Book,
  Bookmark,
  Collection,
  Highlight,
  Note,
  ReadingDay,
  Settings,
  StoredAsset,
} from '@/types'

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
  collections!: EntityTable<Collection, 'id'>
  notes!: EntityTable<Note, 'id'>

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

    // v5 — collections, plus the three fields the shelf now sorts and filters
    // on. `books` has to be restated in full: a store's index list is declared,
    // not patched, so omitting the v1 indexes here would drop them.
    //
    // `*collectionIds` is the multi-entry index that makes "the books in this
    // collection" a key range rather than a scan of the whole library.
    this.version(5)
      .stores({
        books:
          'id, title, author, category, createdAt, updatedAt, lastOpenedAt, progress, finishedAt, shelfOrder, *tags, *collectionIds',
        collections: 'id, name, order, createdAt',
      })
      .upgrade((tx) =>
        // Backfilled rather than left undefined. An IndexedDB index simply does
        // not list a record whose key path is missing, so a book upgraded from
        // v4 without `shelfOrder` would be invisible to every ordered query
        // over it — present in the database and absent from the shelf.
        tx
          .table<Book>('books')
          .toCollection()
          .modify((book) => {
            book.collectionIds ??= []
            book.readingOffset ??= 0
            book.shelfOrder ??= book.createdAt
            // Someone who already read a book to the last page has finished it,
            // whatever day that was; `updatedAt` is the closest date on record.
            book.finishedAt ??= book.progress >= 0.999 ? book.updatedAt : null
          }),
      )

    // v6 — the notes area, and the page range a reading day covered.
    //
    // `bookId` is indexed because the one query notes have beyond "all of
    // them" is "everything I wrote about this book"; `*tags` because a note
    // area that cannot be filed is a pile. `title` and `body` are not indexed
    // and never will be — searching prose is a scan, and IndexedDB has no
    // full-text index to offer.
    this.version(6)
      .stores({
        notes: 'id, bookId, createdAt, updatedAt, *tags',
      })
      .upgrade((tx) =>
        // Explicit nulls rather than absent fields, so "this day predates the
        // timeline" and "this day recorded no pages" read the same downstream
        // instead of one of them being `undefined` and formatting as "NaN".
        tx
          .table<ReadingDay>('readingDays')
          .toCollection()
          .modify((day) => {
            day.firstPage ??= null
            day.lastPage ??= null
          }),
      )
  }
}

export const db = new FolioDB()

/** Short, sortable, collision-resistant enough for a single-device library. */
export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}
