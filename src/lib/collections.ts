import type { BookSummary, Collection, LibrarySort } from '@/types'

/* ---------------------------------------------------------------------------
   Smart shelves
--------------------------------------------------------------------------- */

export type SmartShelfId = 'all' | 'reading' | 'finished' | 'want'

/**
 * The shelves nobody has to file anything onto.
 *
 * Three of the four rows at the top of the library are questions about the
 * books rather than places to put them — a book is "currently reading" because
 * it is open somewhere in the middle, not because someone remembered to say so.
 * Asking a reader to maintain that by hand is asking them to do the app's
 * bookkeeping, and the first time they forget, the shelf is lying.
 *
 * "Want to read" is the interesting one. Everything here is a PDF already on
 * the device, so it cannot mean "not acquired"; it means the honest thing —
 * brought in and not yet opened. That is exactly the pile it describes.
 */
export interface SmartShelf {
  id: SmartShelfId
  label: string
  /** Shown when the shelf is empty. Editorial, never "No items found". */
  empty: string
  match: (book: BookSummary) => boolean
}

export const SMART_SHELVES: readonly SmartShelf[] = [
  {
    id: 'all',
    label: 'All books',
    empty: 'Bring in a book and make yourself at home.',
    match: () => true,
  },
  {
    id: 'reading',
    label: 'Currently reading',
    empty: 'Nothing open at the moment.',
    match: (b) => b.finishedAt === null && b.lastOpenedAt !== null && b.progress > 0,
  },
  {
    id: 'finished',
    label: 'Finished',
    empty: 'Books you have read all the way through will gather here.',
    match: (b) => b.finishedAt !== null,
  },
  {
    id: 'want',
    label: 'Want to read',
    empty: 'Nothing waiting. Every book here has been opened.',
    match: (b) => b.finishedAt === null && (b.lastOpenedAt === null || b.progress === 0),
  },
] as const

export function smartShelf(id: string): SmartShelf | undefined {
  return SMART_SHELVES.find((s) => s.id === id)
}

/* ---------------------------------------------------------------------------
   Selection
--------------------------------------------------------------------------- */

/**
 * Which shelf the library is showing.
 *
 * A smart shelf id, or `collection:<id>` for one of the reader's own. One
 * string so it can live in a single piece of state and be compared with `===`.
 */
export type ShelfSelection = string

export const ALL_BOOKS: ShelfSelection = 'all'

export function collectionSelection(id: string): ShelfSelection {
  return `collection:${id}`
}

export function selectedCollectionId(selection: ShelfSelection): string | null {
  return selection.startsWith('collection:') ? selection.slice('collection:'.length) : null
}

/** The books on a given shelf. Order is applied separately, by `sortBooks`. */
export function booksOnShelf(books: BookSummary[], selection: ShelfSelection): BookSummary[] {
  const collectionId = selectedCollectionId(selection)
  if (collectionId) return books.filter((b) => b.collectionIds.includes(collectionId))
  const shelf = smartShelf(selection)
  return shelf ? books.filter(shelf.match) : books
}

/* ---------------------------------------------------------------------------
   Ordering
--------------------------------------------------------------------------- */

export const SORT_LABELS: Record<LibrarySort, string> = {
  added: 'Recently added',
  recent: 'Recently opened',
  title: 'Title',
  author: 'Author',
  progress: 'Progress',
  manual: 'My order',
}

/** Localised, case-insensitive, and stable enough that "the" is not a letter. */
const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })

/** Titles file under their first real word, the way a librarian would shelve them. */
function sortKey(title: string): string {
  return title.trim().replace(/^(the|a|an)\s+/i, '')
}

export function sortBooks(books: BookSummary[], sort: LibrarySort): BookSummary[] {
  const out = [...books]
  switch (sort) {
    case 'title':
      return out.sort((a, b) => collator.compare(sortKey(a.title), sortKey(b.title)))
    case 'author':
      // Books with no author go to the end rather than sorting under the empty
      // string, where they would sit above everything and look like a bug.
      return out.sort((a, b) => {
        if (!a.author !== !b.author) return a.author ? -1 : 1
        return collator.compare(a.author, b.author) || collator.compare(sortKey(a.title), sortKey(b.title))
      })
    case 'progress':
      return out.sort((a, b) => b.progress - a.progress)
    case 'recent':
      return out.sort((a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0))
    case 'manual':
      return out.sort((a, b) => a.shelfOrder - b.shelfOrder)
    case 'added':
    default:
      return out.sort((a, b) => b.createdAt - a.createdAt)
  }
}

/* ---------------------------------------------------------------------------
   Fractional ordering
--------------------------------------------------------------------------- */

/**
 * A sort key that lands strictly between two neighbours.
 *
 * The point of a float key: dropping a book into the middle of a shelf writes
 * one row. Renumbering 0…n on every drop would write the whole shelf, and on a
 * large library that is a visible stall for a gesture that should feel free.
 *
 * `before`/`after` are the keys either side of the gap; either may be missing
 * at the ends of the shelf.
 */
export function orderBetween(before: number | undefined, after: number | undefined): number {
  if (before === undefined && after === undefined) return Date.now()
  if (before === undefined) return after! - 1000
  if (after === undefined) return before + 1000
  return (before + after) / 2
}

/* ---------------------------------------------------------------------------
   Collection colour
--------------------------------------------------------------------------- */

/**
 * Spine colours for collections, drawn from the same bookbinding cloths the
 * generated covers use — so a collection marker sitting beside a shelf of
 * books looks like it came out of the same room.
 */
export const COLLECTION_HUES = [
  '#7d2f38', // oxblood
  '#2f4436', // forest
  '#2b3a54', // indigo
  '#7a5c38', // tan calf
  '#4a2f45', // plum
  '#1f4442', // teal
  '#733f28', // russet
  '#3d3a38', // slate
] as const

export function hueColor(hue: number): string {
  return COLLECTION_HUES[((hue % COLLECTION_HUES.length) + COLLECTION_HUES.length) % COLLECTION_HUES.length]
}

/**
 * Suggestions offered when the reader has no collections yet.
 *
 * Offered, not seeded. A brand-new library pre-filled with five empty shelves
 * is five pieces of furniture to tidy away; these are one tap each for anyone
 * who wants them and invisible to anyone who does not.
 */
export const SUGGESTED_COLLECTIONS = ['Programming', 'Business', 'Design', 'Fiction', 'Personal'] as const

/** Counts every shelf in one pass over the library. */
export function shelfCounts(
  books: BookSummary[],
  collections: Collection[],
): Map<ShelfSelection, number> {
  const counts = new Map<ShelfSelection, number>()
  for (const shelf of SMART_SHELVES) counts.set(shelf.id, 0)
  for (const collection of collections) counts.set(collectionSelection(collection.id), 0)

  for (const book of books) {
    for (const shelf of SMART_SHELVES) {
      if (shelf.match(book)) counts.set(shelf.id, (counts.get(shelf.id) ?? 0) + 1)
    }
    for (const id of book.collectionIds) {
      const key = collectionSelection(id)
      // Only count collections that still exist; a stale id on a book is not a
      // shelf, and it must not invent a row in the rail.
      if (counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  }
  return counts
}
