/**
 * Dragging books around the library.
 *
 * A private MIME type rather than `text/plain`, for two reasons. It keeps the
 * whole-window PDF drop zone out of the way — that listens for `Files` and
 * never sees this — and it stops a dragged book from being droppable into the
 * search field as a line of text, which is what a plain-text payload offers
 * every text input on the page.
 *
 * `dataTransfer.getData` is deliberately unreadable during `dragover`, so a
 * drop target decides whether to accept by looking at `types` and only reads
 * the id once the drop actually happens. That is what `isBookDrag` is for.
 */
export const BOOK_MIME = 'application/x-folio-book'

export function startBookDrag(event: React.DragEvent, bookId: string): void {
  event.dataTransfer.setData(BOOK_MIME, bookId)
  event.dataTransfer.effectAllowed = 'copyMove'
}

export function isBookDrag(event: React.DragEvent): boolean {
  return Array.from(event.dataTransfer.types).includes(BOOK_MIME)
}

export function droppedBookId(event: React.DragEvent): string | null {
  return event.dataTransfer.getData(BOOK_MIME) || null
}

/**
 * Dragging a collection to reorder the rail.
 *
 * A separate type from `BOOK_MIME` so the two never confuse each other: a
 * collection row is both a drag source and a drop target for books, and one
 * shared payload would let a shelf be dropped onto itself.
 */
export const COLLECTION_MIME = 'application/x-folio-collection'

export function startCollectionDrag(event: React.DragEvent, collectionId: string): void {
  event.dataTransfer.setData(COLLECTION_MIME, collectionId)
  event.dataTransfer.effectAllowed = 'move'
}

export function isCollectionDrag(event: React.DragEvent): boolean {
  return Array.from(event.dataTransfer.types).includes(COLLECTION_MIME)
}

export function droppedCollectionId(event: React.DragEvent): string | null {
  return event.dataTransfer.getData(COLLECTION_MIME) || null
}
