/**
 * Identifying a PDF by its contents.
 *
 * The obvious implementation — SHA-256 the whole file — is the wrong one here.
 * `crypto.subtle.digest` takes a buffer, not a stream, so hashing a 400MB
 * scanned volume means holding 400MB of ArrayBuffer in memory at the exact
 * moment the reader is already importing a 400MB file. On a phone that is the
 * tab being killed, and the failure looks like "adding books is broken".
 *
 * So the fingerprint samples instead: the file's exact length, its first
 * 128KB and its last 128KB. Two PDFs colliding would have to be byte-identical
 * in length, in their header and object offsets, and in their trailer and
 * cross-reference table, while differing somewhere in the middle. That does not
 * happen by accident, and this is a convenience feature — the cost of being
 * wrong is a dialog the reader dismisses, not data loss.
 *
 * Constant memory and constant time, so it is the same instant on a 400MB book
 * as on a 4MB one.
 */

/** Bytes taken from each end. */
const SAMPLE = 128 * 1024

/**
 * A stable content fingerprint, as lower-case hex.
 *
 * The length is folded in first so that two files sharing a head and tail —
 * a truncated download and its complete original, say — cannot collide.
 */
export async function fingerprint(blob: Blob): Promise<string> {
  const head = await blob.slice(0, Math.min(SAMPLE, blob.size)).arrayBuffer()
  const tail =
    blob.size > SAMPLE
      ? await blob.slice(Math.max(0, blob.size - SAMPLE), blob.size).arrayBuffer()
      : new ArrayBuffer(0)

  const size = new TextEncoder().encode(`${blob.size}:`)
  const payload = new Uint8Array(size.byteLength + head.byteLength + tail.byteLength)
  payload.set(size, 0)
  payload.set(new Uint8Array(head), size.byteLength)
  payload.set(new Uint8Array(tail), size.byteLength + head.byteLength)

  const digest = await crypto.subtle.digest('SHA-256', payload)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
