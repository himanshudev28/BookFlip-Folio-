import test from 'node:test'
import assert from 'node:assert/strict'
import {
  columnHeight,
  offsetWithinPage,
  pageAtCentre,
  pageOffset,
  scrollTopFor,
  visibleRange,
} from './scrollLayout.ts'

// A 600px page with an 18px gap: pitch 618. Viewport 700px, so a little over
// one page is on screen at a time — the interesting case for the window.
const PAGE = 600
const GAP = 18
const STEP = PAGE + GAP
const VIEW = 700

test('page offsets are 1-based and start at zero', () => {
  assert.equal(pageOffset(1, STEP), 0)
  assert.equal(pageOffset(2, STEP), STEP)
  assert.equal(pageOffset(10, STEP), 9 * STEP)
})

test('the column has a gap between pages but not after the last', () => {
  assert.equal(columnHeight(1, PAGE, GAP), PAGE)
  assert.equal(columnHeight(3, PAGE, GAP), 3 * PAGE + 2 * GAP)
  assert.equal(columnHeight(0, PAGE, GAP), 0)
})

test('at the top of the book the window starts at page one', () => {
  const { first, last } = visibleRange(0, VIEW, STEP, 400, 1)
  assert.equal(first, 1)
  assert.ok(last >= 2, 'a 700px viewport over 618px pages shows part of page 2')
})

test('the window never runs past either end of the book', () => {
  assert.deepEqual(visibleRange(0, VIEW, STEP, 3, 1), { first: 1, last: 3 })

  const atEnd = visibleRange(pageOffset(400, STEP), VIEW, STEP, 400, 1)
  assert.equal(atEnd.last, 400)
  assert.ok(atEnd.first >= 1 && atEnd.first <= 400)
})

test('the window covers every page touching the viewport', () => {
  // Parked so the viewport straddles pages 5 and 6.
  const scrollTop = pageOffset(5, STEP) + PAGE - 40
  const { first, last } = visibleRange(scrollTop, VIEW, STEP, 400, 0)
  assert.ok(first <= 5, `expected page 5 mounted, window started at ${first}`)
  assert.ok(last >= 6, `expected page 6 mounted, window ended at ${last}`)
})

test('overscan widens the window on both sides', () => {
  const tight = visibleRange(pageOffset(20, STEP), VIEW, STEP, 400, 0)
  const loose = visibleRange(pageOffset(20, STEP), VIEW, STEP, 400, 2)
  assert.equal(loose.first, tight.first - 2)
  assert.equal(loose.last, tight.last + 2)
})

test('the current page is the one under the middle of the viewport', () => {
  // Top of page 7 exactly: its top half fills the upper viewport, so the
  // middle is still inside page 7.
  assert.equal(pageAtCentre(pageOffset(7, STEP), VIEW, STEP, 400), 7)
})

test('the current page does not advance while most of it is still on screen', () => {
  // Scrolled a third into page 7. The old top-edge rule would already be
  // calling this page 8.
  assert.equal(pageAtCentre(pageOffset(7, STEP) + PAGE / 3, VIEW, STEP, 400), 7)
})

test('the current page is clamped to the book', () => {
  assert.equal(pageAtCentre(-500, VIEW, STEP, 400), 1)
  assert.equal(pageAtCentre(pageOffset(400, STEP) + 5000, VIEW, STEP, 400), 400)
})

test('degenerate geometry does not produce nonsense', () => {
  // Before the first page has been measured, height is zero.
  assert.equal(pageAtCentre(0, 0, 0, 0), 1)
  const empty = visibleRange(0, VIEW, 0, 0, 1)
  assert.ok(empty.last < empty.first, 'an empty book should mount nothing')
})

test('the offset within a page round-trips through the scroll position', () => {
  // Two thirds of the way down page 214 — the case the whole field exists for.
  const scrollTop = pageOffset(214, STEP) + STEP * (2 / 3)
  const offset = offsetWithinPage(scrollTop, 214, STEP)

  assert.ok(Math.abs(offset - 2 / 3) < 1e-9)
  assert.ok(Math.abs(scrollTopFor(214, offset, STEP) - scrollTop) < 1e-9)
})

test('the offset is signed, because the reported page is measured at the centre', () => {
  // `pageAtCentre` can report page 6 while the viewport top is still on 5.
  const scrollTop = pageOffset(5, STEP) + PAGE - 40
  const page = pageAtCentre(scrollTop, VIEW, STEP, 400)
  assert.equal(page, 6)

  const offset = offsetWithinPage(scrollTop, page, STEP)
  assert.ok(offset < 0, 'the top edge is still above the page being reported')
  assert.ok(Math.abs(scrollTopFor(page, offset, STEP) - scrollTop) < 1e-9)
})

test('an offset beyond a page either way is clamped, never stored as a jump', () => {
  assert.equal(offsetWithinPage(pageOffset(1, STEP) + STEP * 12, 1, STEP), 1)
  assert.equal(offsetWithinPage(0, 40, STEP), -1)
  assert.equal(offsetWithinPage(100, 1, 0), 0)
})

test('restoring never scrolls above the top of the column', () => {
  assert.equal(scrollTopFor(1, -0.5, STEP), 0)
})
