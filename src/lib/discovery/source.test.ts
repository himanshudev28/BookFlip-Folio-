import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeResults, workKey } from './source.ts'
import type { DiscoveredBook, SearchResult } from './types'
import type { SourceId } from './source.ts'

function book(partial: Partial<DiscoveredBook> & { title: string; source: SourceId }): DiscoveredBook {
  return {
    id: `${partial.source}:${partial.title}`,
    authors: [],
    firstPublishYear: null,
    coverUrl: null,
    subjects: [],
    languages: [],
    description: '',
    sourceUrl: '',
    access: 'none',
    iaId: null,
    ...partial,
  }
}

function result(books: DiscoveredBook[], total = books.length): SearchResult {
  return { books, total }
}

test('the same work from two catalogues collapses to one row', () => {
  const merged = mergeResults([
    result([book({ title: 'Meditations', authors: ['Marcus Aurelius'], source: 'openlibrary' })]),
    result([book({ title: 'Meditations', authors: ['Marcus Aurelius'], source: 'archive' })]),
  ])
  assert.equal(merged.books.length, 1)
})

test('the importable copy is the one kept', () => {
  const merged = mergeResults([
    result([book({ title: 'Meditations', authors: ['Marcus Aurelius'], source: 'googlebooks', access: 'none' })]),
    result([
      book({
        title: 'Meditations',
        authors: ['Marcus Aurelius'],
        source: 'archive',
        access: 'public',
        iaId: 'meditations00marc',
      }),
    ]),
  ])
  assert.equal(merged.books.length, 1)
  assert.equal(merged.books[0].source, 'archive')
  assert.equal(merged.books[0].access, 'public')
})

test('order does not decide the winner', () => {
  const free = book({ title: 'Walden', authors: ['Thoreau'], source: 'archive', access: 'public' })
  const meta = book({ title: 'Walden', authors: ['Thoreau'], source: 'googlebooks', access: 'none' })
  assert.equal(mergeResults([result([free]), result([meta])]).books[0].access, 'public')
  assert.equal(mergeResults([result([meta]), result([free])]).books[0].access, 'public')
})

test('between equals, the one with a cover wins', () => {
  const bare = book({ title: 'Walden', authors: ['Thoreau'], source: 'openlibrary' })
  const withCover = book({ title: 'Walden', authors: ['Thoreau'], source: 'googlebooks', coverUrl: 'x.jpg' })
  assert.equal(mergeResults([result([bare]), result([withCover])]).books[0].coverUrl, 'x.jpg')
})

test('different books by the same author stay separate', () => {
  const merged = mergeResults([
    result([
      book({ title: 'Walden', authors: ['Thoreau'], source: 'openlibrary' }),
      book({ title: 'Civil Disobedience', authors: ['Thoreau'], source: 'openlibrary' }),
    ]),
  ])
  assert.equal(merged.books.length, 2)
})

test('the same title by different authors stays separate', () => {
  const merged = mergeResults([
    result([book({ title: 'Meditations', authors: ['Marcus Aurelius'], source: 'openlibrary' })]),
    result([book({ title: 'Meditations', authors: ['Descartes'], source: 'openlibrary' })]),
  ])
  assert.equal(merged.books.length, 2)
})

test('totals are summed across catalogues', () => {
  const merged = mergeResults([result([], 1200), result([], 340)])
  assert.equal(merged.total, 1540)
})

test('merging nothing is empty rather than broken', () => {
  const merged = mergeResults([])
  assert.deepEqual(merged.books, [])
  assert.equal(merged.total, 0)
})

test('work keys ignore case, punctuation, accents and a leading article', () => {
  const a = workKey(book({ title: 'The Meditations', authors: ['Marcus Aurelius'], source: 'archive' }))
  const b = workKey(book({ title: 'meditations.', authors: ['marcus aurelius'], source: 'openlibrary' }))
  assert.equal(a, b)

  const accented = workKey(book({ title: 'Émile', authors: ['Rousseau'], source: 'archive' }))
  const plain = workKey(book({ title: 'Emile', authors: ['Rousseau'], source: 'openlibrary' }))
  assert.equal(accented, plain)
})

test('a book with no author still has a stable key', () => {
  const a = workKey(book({ title: 'Beowulf', source: 'archive' }))
  const b = workKey(book({ title: 'Beowulf', source: 'openlibrary' }))
  assert.equal(a, b)
})
