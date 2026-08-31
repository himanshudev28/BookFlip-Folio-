/**
 * Reference-counted object URLs.
 *
 * Cover blobs are rendered by many components at once (shelf card, continue
 * reading row, book detail sheet). Creating a URL per mount and revoking on
 * unmount would break every other consumer; never revoking leaks the blob for
 * the life of the document — and with 40 book covers plus PDF payloads that is
 * real memory (spec §27: "release unused object URLs").
 *
 * So URLs are cached per Blob identity and refcounted. The blob is released
 * only when the last holder lets go.
 */

interface Entry {
  url: string
  refs: number
}

const entries = new WeakMap<Blob, Entry>()

export function acquireObjectUrl(blob: Blob): string {
  const existing = entries.get(blob)
  if (existing) {
    existing.refs += 1
    return existing.url
  }
  const entry: Entry = { url: URL.createObjectURL(blob), refs: 1 }
  entries.set(blob, entry)
  return entry.url
}

export function releaseObjectUrl(blob: Blob): void {
  const entry = entries.get(blob)
  if (!entry) return
  entry.refs -= 1
  if (entry.refs <= 0) {
    URL.revokeObjectURL(entry.url)
    entries.delete(blob)
  }
}
