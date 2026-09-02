import { db } from '@/lib/db/schema'
import { DEFAULT_SETTINGS, settingsRepo } from '@/lib/db/settingsRepo'
import { fingerprint } from '@/lib/pdf/fingerprint'
import {
  BlobTable,
  openArchive,
  packArchive,
  type ArchiveManifest,
  type BlobRef,
} from './archive'
import type { Book } from '@/types'

/**
 * Backing up and restoring the whole library.
 *
 * This matters more here than in most applications. Everything Folio holds is
 * in one browser's IndexedDB, and browsers evict that: clearing site data does
 * it, so does storage pressure on a phone, and neither asks first. Without an
 * export, "local-first" means the reader's annotated library is one cleared
 * cache away from gone.
 *
 * Blobs are handled generically rather than field by field. Any value on a
 * record that is a Blob is lifted into the archive's data region and replaced
 * by a reference — so a book's PDF and cover, and a custom backdrop, are all
 * carried without this file knowing which fields those are, and a table added
 * later is backed up correctly without anyone remembering to come back here.
 */

/** Marks a lifted blob inside the manifest. */
const BLOB_KEY = '$blob'

interface BlobMarker {
  [BLOB_KEY]: BlobRef
}

function isBlobMarker(value: unknown): value is BlobMarker {
  return typeof value === 'object' && value !== null && BLOB_KEY in value
}

/** Replaces every Blob on a record with a reference into the data region. */
function lift(record: Record<string, unknown>, table: BlobTable): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(record)) {
    if (value instanceof Blob) {
      const ref = table.add(value)
      out[key] = ref ? { [BLOB_KEY]: ref } : null
    } else {
      out[key] = value
    }
  }
  return out
}

/** The reverse: turns references back into lazy views on the archive. */
function drop(record: Record<string, unknown>, blobAt: (ref: BlobRef | null) => Blob | null): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(record)) {
    out[key] = isBlobMarker(value) ? blobAt(value[BLOB_KEY]) : value
  }
  return out
}

export interface ExportProgress {
  table: string
  done: number
  total: number
}

/**
 * Builds the archive.
 *
 * Records are read table by table, but the PDF bytes are never read at all —
 * IndexedDB hands back blob handles, and those go straight into the container
 * as references. Exporting a 4GB library costs 4GB of disk write and almost no
 * memory.
 */
export async function exportLibrary(onProgress?: (progress: ExportProgress) => void): Promise<Blob> {
  const blobs = new BlobTable()
  const tables: Record<string, unknown[]> = {}
  const summary: Record<string, number> = {}

  // Every declared table except settings, which is a singleton and is carried
  // separately so a restore can decide about it on its own terms.
  const sources = db.tables.filter((table) => table.name !== 'settings')

  for (const source of sources) {
    const rows = await source.toArray()
    onProgress?.({ table: source.name, done: 0, total: rows.length })
    tables[source.name] = rows.map((row) => lift(row as Record<string, unknown>, blobs))
    summary[source.name] = rows.length
    onProgress?.({ table: source.name, done: rows.length, total: rows.length })
  }

  const manifest: ArchiveManifest = {
    format: 'folio-archive',
    version: 1,
    createdAt: Date.now(),
    summary,
    tables,
    settings: await settingsRepo.get(),
  }

  return packArchive(manifest, blobs)
}

/** A name for the downloaded file, dated so backups sort and do not overwrite. */
export function archiveFileName(at = new Date()): string {
  const date = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`
  return `folio-library-${date}.folio`
}

export interface ImportSummary {
  booksAdded: number
  booksSkipped: number
  /** Rows restored across every other table. */
  recordsRestored: number
  settingsRestored: boolean
}

export interface ArchivePreview {
  createdAt: number
  summary: Record<string, number>
}

/** Reads just enough to tell the reader what they are about to restore. */
export async function inspectArchive(file: Blob): Promise<ArchivePreview> {
  const { manifest } = await openArchive(file)
  return { createdAt: manifest.createdAt, summary: manifest.summary ?? {} }
}

/**
 * Restores an archive alongside whatever is already here.
 *
 * A merge, not a replacement. Someone restoring a backup onto a device that
 * already has books is far more likely to be consolidating than to be asking
 * for everything on this device to be destroyed — and of the two possible
 * mistakes, only one of them loses data.
 *
 * Books already present are skipped, matched first on id (the same library
 * restored twice) and then on content fingerprint (the same PDF that arrived by
 * a different route). Everything else is keyed by its own id and simply put, so
 * restoring the same archive twice changes nothing the second time.
 *
 * Settings are restored only into an empty library. That is the case where the
 * archive is genuinely "this reader's Folio"; anywhere else, silently replacing
 * someone's theme and reading preferences with a backup's is not a restore, it
 * is a surprise.
 */
export async function importLibrary(
  file: Blob,
  onProgress?: (progress: ExportProgress) => void,
): Promise<ImportSummary> {
  const { manifest, blobAt } = await openArchive(file)

  const wasEmpty = (await db.books.count()) === 0
  const existing = await db.books.toArray()
  const existingIds = new Set(existing.map((book) => book.id))
  const existingHashes = new Set(existing.map((book) => book.contentHash).filter(Boolean) as string[])

  let booksAdded = 0
  let booksSkipped = 0
  let recordsRestored = 0

  const incomingBooks = (manifest.tables.books ?? []) as Array<Record<string, unknown>>

  for (let i = 0; i < incomingBooks.length; i++) {
    onProgress?.({ table: 'books', done: i, total: incomingBooks.length })
    const book = drop(incomingBooks[i], blobAt) as unknown as Book

    if (existingIds.has(book.id)) {
      booksSkipped++
      continue
    }

    // Archives written before fingerprints, or by a version that did not record
    // them, still get de-duplicated — the blob is right here.
    let hash = book.contentHash
    if (!hash && book.fileBlob instanceof Blob) {
      hash = await fingerprint(book.fileBlob)
      book.contentHash = hash
    }
    if (hash && existingHashes.has(hash)) {
      booksSkipped++
      continue
    }

    await db.books.put(book)
    existingIds.add(book.id)
    if (hash) existingHashes.add(hash)
    booksAdded++
  }
  onProgress?.({ table: 'books', done: incomingBooks.length, total: incomingBooks.length })

  // Everything else is keyed by its own id, so a put is idempotent. Only tables
  // this build actually has are restored: an archive from a newer version may
  // carry one this app has never heard of, and that is not a failure.
  const known = new Set(db.tables.map((table) => table.name))

  for (const [name, rows] of Object.entries(manifest.tables)) {
    if (name === 'books' || !known.has(name)) continue
    const records = (rows as Array<Record<string, unknown>>).map((row) => drop(row, blobAt))
    if (records.length === 0) continue
    onProgress?.({ table: name, done: 0, total: records.length })
    await db.table(name).bulkPut(records)
    recordsRestored += records.length
    onProgress?.({ table: name, done: records.length, total: records.length })
  }

  let settingsRestored = false
  if (wasEmpty && manifest.settings && typeof manifest.settings === 'object') {
    // `id` is dropped from both sides: it is the singleton key, the repo sets
    // it, and letting an archive carry one in would let a malformed backup
    // write the settings row somewhere nothing will ever read it again.
    const { id: _archiveId, ...incoming } = manifest.settings as Record<string, unknown>
    const { id: _defaultId, ...defaults } = DEFAULT_SETTINGS
    // Spread over the current defaults so a field this build added, and the
    // archive has never heard of, is not left undefined.
    await settingsRepo.update({ ...defaults, ...incoming })
    settingsRestored = true
  }

  return { booksAdded, booksSkipped, recordsRestored, settingsRestored }
}
