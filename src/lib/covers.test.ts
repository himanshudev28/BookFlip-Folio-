import test from 'node:test'
import assert from 'node:assert/strict'
import { blockDepth, blockSplit, spineThickness } from './covers.ts'

/**
 * Thickness is the one piece of the physical illusion that is arithmetic
 * rather than art: if the curve is not monotonic, a longer book can be drawn
 * thinner than a shorter one, and nothing on screen would say so.
 */

test('a longer book is never drawn thinner than a shorter one', () => {
  // From 1, not 0. A page count of zero means "we could not read it", not "a
  // book of no pages", and both functions deliberately give that case a body
  // of its own rather than drawing it as the thinnest thing on the shelf.
  const counts = [1, 12, 30, 80, 150, 400, 900, 1600, 5000]
  for (let i = 1; i < counts.length; i++) {
    assert.ok(
      spineThickness(counts[i]) >= spineThickness(counts[i - 1]),
      `spine: ${counts[i]} pages thinner than ${counts[i - 1]}`,
    )
    assert.ok(
      blockDepth(counts[i]) >= blockDepth(counts[i - 1]),
      `block: ${counts[i]} pages thinner than ${counts[i - 1]}`,
    )
  }
})

test('a book of unknown length is still drawn as a book', () => {
  // Import failures and malformed PDFs land here. Zero is not a thickness.
  assert.ok(spineThickness(0) > 0)
  assert.ok(blockDepth(0) > 0)
})

test('a pamphlet and a doorstop are visibly different objects', () => {
  // The failure this replaced put every real book within a few pixels of every
  // other, which is a distinction only a ruler could make.
  assert.ok(blockDepth(800) - blockDepth(40) >= 8)
})

test('thickness stops growing once a book is simply thick', () => {
  assert.equal(blockDepth(2000), blockDepth(20000))
})

/* --- the split across an open book --------------------------------------- */

test('the two halves always add up to the whole book', () => {
  for (const page of [1, 2, 57, 199, 400]) {
    const depth = blockDepth(400)
    const { left, right } = blockSplit(page, 400, depth)
    assert.ok(Math.abs(left + right - depth) < 0.05, `page ${page}: ${left} + ${right} ≠ ${depth}`)
  }
})

test('at the very start everything is still to come, and at the end nothing is', () => {
  const depth = blockDepth(300)
  assert.deepEqual(blockSplit(1, 300, depth), { left: 0, right: depth })
  assert.deepEqual(blockSplit(300, 300, depth), { left: depth, right: 0 })
})

test('the block moves from right to left as the book is read', () => {
  const depth = blockDepth(500)
  let previous = -1
  for (const page of [1, 100, 250, 400, 500]) {
    const { left } = blockSplit(page, 500, depth)
    assert.ok(left > previous, `page ${page} did not add to the read side`)
    previous = left
  }
})

test('a page beyond either end of the book cannot invert the block', () => {
  const depth = blockDepth(200)
  for (const page of [-40, 0, 201, 9999]) {
    const { left, right } = blockSplit(page, 200, depth)
    assert.ok(left >= 0 && right >= 0, `page ${page} produced a negative block`)
    assert.ok(left <= depth && right <= depth)
  }
})

test('a one-page document has no block to divide', () => {
  assert.deepEqual(blockSplit(1, 1, blockDepth(1)), { left: 0, right: 0 })
  assert.deepEqual(blockSplit(1, 0, blockDepth(0)), { left: 0, right: 0 })
})
