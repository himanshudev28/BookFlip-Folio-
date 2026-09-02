import test from 'node:test'
import assert from 'node:assert/strict'
import { BlobTable, NotAnArchiveError, openArchive, packArchive, type ArchiveManifest } from './archive.ts'

function manifestOf(tables: Record<string, unknown[]>): ArchiveManifest {
  return {
    format: 'folio-archive',
    version: 1,
    createdAt: 1_700_000_000_000,
    summary: {},
    tables,
    settings: { theme: 'dark' },
  }
}

async function textOf(blob: Blob | null): Promise<string | null> {
  return blob ? new TextDecoder().decode(await blob.arrayBuffer()) : null
}

test('a packed archive reads back its manifest', async () => {
  const table = new BlobTable()
  const archive = packArchive(manifestOf({ books: [{ id: 'a' }] }), table)

  const opened = await openArchive(archive)
  assert.equal(opened.manifest.version, 1)
  assert.deepEqual(opened.manifest.tables.books, [{ id: 'a' }])
  assert.deepEqual(opened.manifest.settings, { theme: 'dark' })
})

test('blobs come back byte for byte, in any order', async () => {
  const table = new BlobTable()
  const first = table.add(new Blob(['the first book']))
  const second = table.add(new Blob(['the second, which is longer']))
  const third = table.add(new Blob(['third']))

  const opened = await openArchive(packArchive(manifestOf({}), table))
  // Deliberately out of order: offsets must be absolute, not sequential reads.
  assert.equal(await textOf(opened.blobAt(third)), 'third')
  assert.equal(await textOf(opened.blobAt(first)), 'the first book')
  assert.equal(await textOf(opened.blobAt(second)), 'the second, which is longer')
})

test('a missing blob stays missing', async () => {
  const table = new BlobTable()
  assert.equal(table.add(null), null)
  const opened = await openArchive(packArchive(manifestOf({}), table))
  assert.equal(opened.blobAt(null), null)
})

test('an empty blob round-trips', async () => {
  const table = new BlobTable()
  const ref = table.add(new Blob([]))
  const opened = await openArchive(packArchive(manifestOf({}), table))
  assert.equal(await textOf(opened.blobAt(ref)), '')
})

test('blob type is preserved', async () => {
  const table = new BlobTable()
  const ref = table.add(new Blob(['%PDF-'], { type: 'application/pdf' }))
  const opened = await openArchive(packArchive(manifestOf({}), table))
  assert.equal(opened.blobAt(ref)?.type, 'application/pdf')
})

test('a manifest containing multi-byte characters is measured in bytes', async () => {
  // The header records a byte length. A manifest full of non-ASCII would be
  // cut short if that were ever computed from string length instead.
  const table = new BlobTable()
  const ref = table.add(new Blob(['payload']))
  const archive = packArchive(
    manifestOf({ books: [{ title: 'Émile — 日本語のタイトル 📚' }] }),
    table,
  )

  const opened = await openArchive(archive)
  assert.equal((opened.manifest.tables.books[0] as { title: string }).title, 'Émile — 日本語のタイトル 📚')
  assert.equal(await textOf(opened.blobAt(ref)), 'payload', 'data region misaligned by the manifest')
})

test('a very large manifest length still parses', async () => {
  const table = new BlobTable()
  const many = Array.from({ length: 400 }, (_, i) => ({ id: `book-${i}`, title: 'x'.repeat(60) }))
  const opened = await openArchive(packArchive(manifestOf({ books: many }), table))
  assert.equal(opened.manifest.tables.books.length, 400)
})

test('anything that is not an archive is refused', async () => {
  await assert.rejects(() => openArchive(new Blob(['just some text'])), NotAnArchiveError)
  await assert.rejects(() => openArchive(new Blob([])), NotAnArchiveError)
  await assert.rejects(() => openArchive(new Blob(['%PDF-1.7 ...'])), NotAnArchiveError)
})

test('a truncated archive is refused rather than half-restored', async () => {
  const table = new BlobTable()
  table.add(new Blob(['a book']))
  const archive = packArchive(manifestOf({ books: [{ id: 'a' }] }), table)
  const cut = archive.slice(0, archive.size - 40)
  await assert.rejects(() => openArchive(cut), NotAnArchiveError)
})

test('a blob reference past the end yields nothing rather than throwing', async () => {
  const table = new BlobTable()
  table.add(new Blob(['short']))
  const opened = await openArchive(packArchive(manifestOf({}), table))
  assert.equal(opened.blobAt({ offset: 10_000, size: 50, type: '' }), null)
})
