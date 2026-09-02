import test from 'node:test'
import assert from 'node:assert/strict'
import { fingerprint } from './fingerprint.ts'

/** A blob of `size` bytes filled from a repeating pattern, seeded by `seed`. */
function blobOf(size: number, seed = 1): Blob {
  const bytes = new Uint8Array(size)
  for (let i = 0; i < size; i++) bytes[i] = (i * 31 + seed) % 251
  return new Blob([bytes])
}

test('the same bytes always give the same fingerprint', async () => {
  const a = await fingerprint(blobOf(5000))
  const b = await fingerprint(blobOf(5000))
  assert.equal(a, b)
  assert.match(a, /^[0-9a-f]{64}$/)
})

test('different content of the same length differs', async () => {
  const a = await fingerprint(blobOf(5000, 1))
  const b = await fingerprint(blobOf(5000, 2))
  assert.notEqual(a, b)
})

test('a truncated file does not collide with its original', async () => {
  // Same bytes from the start, different length. Without folding the length in,
  // a partial download and the complete file could hash alike.
  const whole = new Uint8Array(4000).fill(7)
  const part = whole.slice(0, 3000)
  assert.notEqual(await fingerprint(new Blob([whole])), await fingerprint(new Blob([part])))
})

test('works on a file smaller than one sample window', async () => {
  const tiny = await fingerprint(new Blob([new Uint8Array([1, 2, 3])]))
  assert.match(tiny, /^[0-9a-f]{64}$/)
  assert.notEqual(tiny, await fingerprint(new Blob([new Uint8Array([1, 2, 4])])))
})

test('an empty file is still fingerprintable', async () => {
  assert.match(await fingerprint(new Blob([])), /^[0-9a-f]{64}$/)
})

test('a change near the start is seen', async () => {
  const size = 400 * 1024
  const a = new Uint8Array(size).fill(9)
  const b = a.slice()
  b[10] = 1
  assert.notEqual(await fingerprint(new Blob([a])), await fingerprint(new Blob([b])))
})

test('a change near the end is seen', async () => {
  const size = 400 * 1024
  const a = new Uint8Array(size).fill(9)
  const b = a.slice()
  b[size - 10] = 1
  assert.notEqual(await fingerprint(new Blob([a])), await fingerprint(new Blob([b])))
})

test('a change only in the middle of a large file is NOT seen', async () => {
  // The documented limit of sampling, pinned deliberately rather than left to
  // be discovered. Two PDFs identical in length, header, object offsets and
  // trailer but differing in the middle would be called the same book. The
  // cost of that is a dialog the reader dismisses, which is the trade being
  // made for constant memory on a 400MB import.
  const size = 400 * 1024
  const a = new Uint8Array(size).fill(9)
  const b = a.slice()
  b[size / 2] = 1
  assert.equal(await fingerprint(new Blob([a])), await fingerprint(new Blob([b])))
})
