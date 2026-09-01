import test from 'node:test'
import assert from 'node:assert/strict'
import { searchBook } from './search.ts'
import type { PdfDocument, TextItemBox } from './PdfDocument'

/**
 * Search is the one part of the reader that cannot be checked by looking at it.
 * A missed match looks exactly like a book that does not contain the phrase,
 * and the failure is silent in both directions — which is why the awkward cases
 * are pinned here rather than trusted.
 *
 * Run with `npm test`. No test framework: `node --test` strips the types and
 * runs this file directly.
 */

const PAGE = { width: 600, height: 800 }
const LINE_HEIGHT = 12

/**
 * A page of text runs as pdf.js actually hands them over — cut wherever the
 * typesetting changed, not at words. Each inner array is one line; its strings
 * are the runs on that line, laid out end to end.
 */
function page(lines: string[][]): TextItemBox[] {
  const boxes: TextItemBox[] = []
  lines.forEach((runs, row) => {
    let left = 50
    for (const text of runs) {
      const width = text.length * 5.2
      boxes.push({
        index: boxes.length,
        text,
        left,
        top: 60 + row * (LINE_HEIGHT + 4),
        width,
        height: LINE_HEIGHT,
        angle: 0,
      })
      left += width
    }
  })
  return boxes
}

/** Only the three members `searchBook` touches. */
function book(pages: TextItemBox[][]): PdfDocument {
  return {
    numPages: pages.length,
    getTextBoxes: async (n: number) => pages[n - 1],
    getPageSize: async () => PAGE,
  } as unknown as PdfDocument
}

test('finds a phrase split across runs by a font change', async () => {
  const hits = await searchBook(book([page([['Modern ', 'machine', ' learning', ' is everywhere.']])]), 'machine learning')
  assert.equal(hits.length, 1)
  assert.equal(hits[0].pageNumber, 1)
  assert.ok(hits[0].rects.length >= 1)
})

test('finds a phrase broken across a line break', async () => {
  // Neither run carries a space; only their geometry says a word ended.
  const hits = await searchBook(book([page([['the modern machine'], ['learning model']])]), 'machine learning')
  assert.equal(hits.length, 1)
  assert.equal(hits[0].rects.length, 2, 'a match over two lines needs a rect per line')
  assert.ok(hits[0].rects[1].y > hits[0].rects[0].y)
})

test('does not invent a space inside a word cut by a style change', async () => {
  const hits = await searchBook(book([page([['hyper', 'parameter', ' tuning']])]), 'hyperparameter')
  assert.equal(hits.length, 1)
})

test('is case insensitive', async () => {
  const hits = await searchBook(book([page([['Machine Learning Models']])]), 'MACHINE learning')
  assert.equal(hits.length, 1)
})

test('numbers every occurrence in reading order', async () => {
  const hits = await searchBook(
    book([page([['a habit is a habit']]), page([['no match here']]), page([['one more habit']])]),
    'habit',
  )
  assert.deepEqual(hits.map((h) => h.pageNumber), [1, 1, 3])
  assert.deepEqual(hits.map((h) => h.index), [0, 1, 2])
})

test('does not return overlapping matches', async () => {
  assert.equal((await searchBook(book([page([['aaaa']])]), 'aa')).length, 2)
})

test('rects stay inside the page and cover only the match', async () => {
  const [hit] = await searchBook(book([page([['Modern machine learning is everywhere.']])]), 'machine')
  for (const r of hit.rects) {
    assert.ok(r.x >= 0 && r.x + r.width <= 1, `x out of range: ${r.x}+${r.width}`)
    assert.ok(r.y >= 0 && r.y <= 1, `y out of range: ${r.y}`)
    assert.ok(r.height > 0)
  }
  // 7 characters of a 38-character run: about a fifth of it, not all of it.
  const width = hit.rects.reduce((n, r) => n + r.width, 0)
  assert.ok(width > 0.01 && width < 0.12, `rect width looks wrong: ${width}`)
})

test('snippet carries context either side of the match', async () => {
  const [hit] = await searchBook(
    book([page([['In our data-driven world we tend to overvalue numbers and undervalue anything soft.']])]),
    'overvalue',
  )
  assert.equal(hit.snippet.match, 'overvalue')
  assert.ok(hit.snippet.before.includes('tend to'))
  assert.ok(hit.snippet.after.includes('numbers'))
})

test('reports progress once per page and finishes', async () => {
  const seen: Array<{ pagesScanned: number; done: boolean }> = []
  await searchBook(book([page([['x']]), page([['habit']]), page([['y']])]), 'habit', {
    onBatch: (_, progress) => seen.push(progress),
  })
  assert.equal(seen.length, 3)
  assert.equal(seen.at(-1)?.pagesScanned, 3)
  assert.equal(seen.at(-1)?.done, true)
})

test('honours the result limit', async () => {
  const hits = await searchBook(book([page([['habit habit habit habit habit']])]), 'habit', { limit: 3 })
  assert.equal(hits.length, 3)
})

test('aborts', async () => {
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(() =>
    searchBook(book(Array.from({ length: 40 }, () => page([['habit']]))), 'habit', {
      signal: controller.signal,
    }),
  )
})

test('finds nothing for an empty or too-short query', async () => {
  const doc = book([page([['habit']])])
  assert.equal((await searchBook(doc, '')).length, 0)
  assert.equal((await searchBook(doc, '   ')).length, 0)
})
