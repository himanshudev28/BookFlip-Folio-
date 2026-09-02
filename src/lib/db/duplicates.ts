import { db } from './schema'
import { booksRepo } from './booksRepo'
import { fingerprint } from '@/lib/pdf/fingerprint'
import type { BookSummary } from '@/types'

/**
 * Noticing that a book is already on the shelf.
 *
 * Two properties matter more than exhaustiveness here. It must not load a
 * single PDF it does not have to — a library is gigabytes, and the check runs
 * at the moment the reader is already importing a large file. And it must be
 * right about the books it does check, because "this book already exists" about
 * a book that does not is a worse experience than no detection at all.
 *
 * So the comparison runs entirely over summaries, which carry no PDF bytes.
 * Books imported before fingerprints existed have none, and rather than
 * rehashing the whole library to fix that, they are filled in opportunistically:
 * only a book whose byte length exactly matches the incoming file is worth
 * opening, and there is almost never more than one of those.
 */
export interface DuplicateMatch {
  existing: BookSummary
  /** True when the file names differ, which is worth saying out loud. */
  renamed: boolean
}

export async function findDuplicate(file: File, hash: string): Promise<DuplicateMatch | null> {
  const summaries = await booksRepo.listSummaries()

  const known = summaries.find((book) => book.contentHash === hash)
  if (known) return { existing: known, renamed: known.fileName !== file.name }

  // Nothing matched among the books that have a fingerprint. Any book that
  // predates fingerprints and is exactly the same length is now worth opening
  // — and worth recording, so this is the last time it has to be.
  const candidates = summaries.filter((book) => !book.contentHash && book.fileSize === file.size)

  for (const candidate of candidates) {
    const record = await db.books.get(candidate.id)
    if (!record) continue

    const computed = await fingerprint(record.fileBlob)
    await db.books.update(candidate.id, { contentHash: computed })

    if (computed === hash) {
      return { existing: { ...candidate, contentHash: computed }, renamed: candidate.fileName !== file.name }
    }
  }

  return null
}
