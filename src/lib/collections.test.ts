import test from 'node:test'
import assert from 'node:assert/strict'
import {
  booksOnShelf,
  collectionSelection,
  orderBetween,
  selectedCollectionId,
  shelfCounts,
  smartShelf,
  sortBooks,
} from './collections.ts'
import type { BookSummary, Collection } from '../types/index.ts'

/**
 * The shelving rules are the part of collections that can be quietly wrong: a
 * book that belongs on "Currently reading" and is not there is not an error,
 * it is an absence, and nobody notices an absence.
 */

let seq = 0
function book(patch: Partial<BookSummary> = {}): BookSummary {
  seq += 1
  return {
    id: `b${seq}`,
    title: `Book ${seq}`,
    author: 'Someone',
    description: '',
    cover: null,
    fileName: 'x.pdf',
    fileSize: 1,
    pageCount: 200,
    category: '',
    tags: [],
    collectionIds: [],
    createdAt: seq,
    updatedAt: seq,
    lastOpenedAt: null,
    currentPage: 1,
    progress: 0,
    readingOffset: 0,
    finishedAt: null,
    shelfOrder: seq,
    ...patch,
  }
}

function collection(id: string, order: number): Collection {
  return { id, name: id, hue: 0, order, createdAt: 0, updatedAt: 0 }
}

/* --- smart shelves ------------------------------------------------------- */

test('a book that has been opened and left part-read is currently reading', () => {
  const reading = book({ lastOpenedAt: 100, progress: 0.4 })
  assert.equal(smartShelf('reading')!.match(reading), true)
  assert.equal(smartShelf('want')!.match(reading), false)
  assert.equal(smartShelf('finished')!.match(reading), false)
})

test('a book nobody has opened is a book they want to read', () => {
  const fresh = book()
  assert.equal(smartShelf('want')!.match(fresh), true)
  assert.equal(smartShelf('reading')!.match(fresh), false)
})

test('finishing a book takes it off currently reading, whatever the progress', () => {
  // The case the old `progress < 1` test got wrong: a reference book closed
  // near the end and marked done still read as 87% and stayed in the pile.
  const done = book({ lastOpenedAt: 100, progress: 0.87, finishedAt: 200 })
  assert.equal(smartShelf('finished')!.match(done), true)
  assert.equal(smartShelf('reading')!.match(done), false)
  assert.equal(smartShelf('want')!.match(done), false)
})

test('every book is on exactly one of the three real shelves', () => {
  const library = [
    book(),
    book({ lastOpenedAt: 5, progress: 0.5 }),
    book({ lastOpenedAt: 5, progress: 1, finishedAt: 9 }),
    // Opened, then closed again without reading anything.
    book({ lastOpenedAt: 5, progress: 0 }),
  ]
  for (const b of library) {
    const on = (['reading', 'finished', 'want'] as const).filter((id) => smartShelf(id)!.match(b))
    assert.equal(on.length, 1, `${b.id} is on ${on.length} shelves: ${on.join(', ')}`)
  }
})

/* --- selection ----------------------------------------------------------- */

test('a collection selection round-trips and never collides with a smart shelf', () => {
  assert.equal(selectedCollectionId(collectionSelection('abc')), 'abc')
  assert.equal(selectedCollectionId('finished'), null)
})

test('a shelf shows only the books filed on it', () => {
  const filed = book({ collectionIds: ['x'] })
  const both = book({ collectionIds: ['x', 'y'] })
  const loose = book()
  const library = [filed, both, loose]

  assert.deepEqual(
    booksOnShelf(library, collectionSelection('x')).map((b) => b.id),
    [filed.id, both.id],
  )
  assert.equal(booksOnShelf(library, 'all').length, 3)
})

/* --- ordering ------------------------------------------------------------ */

test('titles file under their first real word', () => {
  const library = [book({ title: 'The Zoo' }), book({ title: 'Atlas' }), book({ title: 'A Yard' })]
  assert.deepEqual(
    sortBooks(library, 'title').map((b) => b.title),
    ['Atlas', 'A Yard', 'The Zoo'],
  )
})

test('books with no author sort to the end rather than to the top', () => {
  const library = [book({ author: '' }), book({ author: 'Zeno' }), book({ author: 'Aro' })]
  assert.deepEqual(
    sortBooks(library, 'author').map((b) => b.author),
    ['Aro', 'Zeno', ''],
  )
})

test('sorting never mutates the array it was given', () => {
  const library = [book({ title: 'B' }), book({ title: 'A' })]
  const before = library.map((b) => b.title)
  sortBooks(library, 'title')
  assert.deepEqual(
    library.map((b) => b.title),
    before,
  )
})

test('a key between two others is strictly between them', () => {
  const mid = orderBetween(1000, 2000)
  assert.ok(mid > 1000 && mid < 2000)
  assert.ok(orderBetween(undefined, 1000) < 1000)
  assert.ok(orderBetween(1000, undefined) > 1000)
})

test('inserting repeatedly at the same gap keeps producing a new key', () => {
  // A float key only works if it never runs out of room in practice. Ten moves
  // into the same gap is far more than a reader will make in one sitting.
  let before = 0
  let after = 1000
  for (let i = 0; i < 10; i++) {
    const next = orderBetween(before, after)
    assert.ok(next > before && next < after, `ran out of room after ${i} moves`)
    after = next
  }
})

/* --- counts -------------------------------------------------------------- */

test('the rail counts every shelf in one pass, and ignores ids of deleted shelves', () => {
  const collections = [collection('x', 1)]
  const library = [
    book({ collectionIds: ['x'], lastOpenedAt: 5, progress: 0.3 }),
    // Still carrying the id of a collection that has since been deleted.
    book({ collectionIds: ['gone'] }),
    book({ finishedAt: 7 }),
  ]

  const counts = shelfCounts(library, collections)
  assert.equal(counts.get('all'), 3)
  assert.equal(counts.get('reading'), 1)
  assert.equal(counts.get('finished'), 1)
  assert.equal(counts.get('want'), 1)
  assert.equal(counts.get(collectionSelection('x')), 1)
  assert.equal(counts.has(collectionSelection('gone')), false)
})
