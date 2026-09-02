/**
 * The Folio archive container.
 *
 * A backup of this app is mostly PDFs — a library is gigabytes of them — and
 * that single fact rules out the obvious formats. JSON with base64 blobs is a
 * third larger than the data and has to exist as one enormous string in memory
 * before it can be written. A zip needs a dependency, and a compressing one at
 * that, to compress files that are already compressed.
 *
 * So the container is deliberately plain:
 *
 *     FOLIO-ARCHIVE-1\n
 *     <manifest length in bytes, decimal>\n
 *     <manifest JSON>
 *     <every blob, concatenated, in the order the manifest lists them>
 *
 * The manifest holds each record with its blobs replaced by `{offset, size}`
 * into that trailing region.
 *
 * What this buys is that neither direction ever holds the library in memory.
 * Writing, because `new Blob([...])` references its parts rather than copying
 * them, so the browser streams them to disk on download. Reading, because
 * `blob.slice()` on a file the reader picked is a lazy, disk-backed view — a
 * 4GB restore moves 4GB from a file into IndexedDB without ever materialising
 * more than one book at a time.
 */

export const MAGIC = 'FOLIO-ARCHIVE-1'

/** Where a blob lives in the archive's data region. */
export interface BlobRef {
  offset: number
  size: number
  type: string
}

export interface ArchiveManifest {
  format: 'folio-archive'
  version: 1
  createdAt: number
  /** Purely informational, shown before a restore so the reader knows what it is. */
  summary: Record<string, number>
  tables: Record<string, unknown[]>
  settings: unknown
}

/**
 * Collects blobs while a manifest is being built, handing back the reference
 * that replaces each one.
 */
export class BlobTable {
  private parts: Blob[] = []
  private offset = 0

  add(blob: Blob | null | undefined): BlobRef | null {
    if (!blob) return null
    const ref = { offset: this.offset, size: blob.size, type: blob.type || 'application/octet-stream' }
    this.parts.push(blob)
    this.offset += blob.size
    return ref
  }

  get blobs(): Blob[] {
    return this.parts
  }
}

/** Assembles the finished archive. Nothing is read into memory here. */
export function packArchive(manifest: ArchiveManifest, table: BlobTable): Blob {
  const json = new TextEncoder().encode(JSON.stringify(manifest))
  const header = new TextEncoder().encode(`${MAGIC}\n${json.byteLength}\n`)
  return new Blob([header, json, ...table.blobs], { type: 'application/octet-stream' })
}

export class NotAnArchiveError extends Error {
  constructor(message = 'That file is not a Folio backup.') {
    super(message)
    this.name = 'NotAnArchiveError'
  }
}

export interface OpenedArchive {
  manifest: ArchiveManifest
  /** Rebuilds one blob as a lazy view into the archive. Never copies. */
  blobAt: (ref: BlobRef | null) => Blob | null
}

/**
 * Reads an archive's header and manifest, leaving the data region on disk.
 *
 * The header is found by scanning only the first kilobyte: the manifest length
 * is a decimal number of unknown width, and reading the whole file to find a
 * newline would defeat the entire point of the format.
 */
export async function openArchive(file: Blob): Promise<OpenedArchive> {
  const probe = new Uint8Array(await file.slice(0, 1024).arrayBuffer())
  const text = new TextDecoder().decode(probe)

  if (!text.startsWith(`${MAGIC}\n`)) throw new NotAnArchiveError()

  const secondNewline = text.indexOf('\n', MAGIC.length + 1)
  if (secondNewline === -1) throw new NotAnArchiveError('This backup is damaged: no manifest length.')

  const lengthText = text.slice(MAGIC.length + 1, secondNewline)
  const manifestLength = Number(lengthText)
  if (!Number.isInteger(manifestLength) || manifestLength <= 0) {
    throw new NotAnArchiveError('This backup is damaged: unreadable manifest length.')
  }

  // Byte offsets, not character offsets: the magic and the length are ASCII, so
  // here they coincide, but computing the data start from the decoded string
  // would be wrong the moment either stopped being.
  const headerBytes = new TextEncoder().encode(`${MAGIC}\n${lengthText}\n`).byteLength
  const manifestEnd = headerBytes + manifestLength
  if (manifestEnd > file.size) throw new NotAnArchiveError('This backup is truncated.')

  let manifest: ArchiveManifest
  try {
    manifest = JSON.parse(new TextDecoder().decode(await file.slice(headerBytes, manifestEnd).arrayBuffer()))
  } catch {
    throw new NotAnArchiveError('This backup is damaged: unreadable manifest.')
  }

  if (manifest?.format !== 'folio-archive') throw new NotAnArchiveError()

  return {
    manifest,
    blobAt(ref) {
      if (!ref) return null
      const start = manifestEnd + ref.offset
      const end = start + ref.size
      // A reference past the end of the file means a truncated download. Better
      // an empty blob for one cover than a failed restore of a whole library.
      if (end > file.size) return null
      return file.slice(start, end, ref.type)
    },
  }
}
