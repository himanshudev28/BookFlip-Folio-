import type { DiscoveredBook, SearchResult } from './types'

/**
 * Where discovered books come from.
 *
 * Folio started with one catalogue, and one catalogue is a single point of
 * failure for the whole Discover tab: when Open Library is slow or down, the
 * feature is simply broken, and its coverage decides what the reader is allowed
 * to find. An interface with several implementations behind it fixes both.
 *
 * Two rules every source has to honour, because they are the ones that keep
 * this feature legitimate:
 *
 *   1. A source reports `access` honestly. `public` means the full text is
 *      genuinely public domain or openly licensed and may be imported;
 *      `borrowable` and `none` are linked out to their own site and never
 *      downloaded. Nothing here scrapes or works around an access control.
 *   2. A source that cannot be reached from a browser does not ship. Standard
 *      Ebooks is the live example — its OPDS feed answers 401 without
 *      credentials, so an entry for it would be a switch that never works.
 */
export interface DiscoverySource {
  id: SourceId
  /** Shown on the filter chip and on every result it produced. */
  name: string
  /** One line, for the settings list. */
  blurb: string
  /** Where the catalogue itself lives, for attribution. */
  homepage: string
  /**
   * Whether this source can ever yield an importable file.
   *
   * Metadata-only catalogues are still worth searching — they are often the
   * ones that know a book exists — but the reader should know before they
   * search that nothing here will be downloadable.
   */
  canProvideFiles: boolean
  search(query: string, options: { signal?: AbortSignal; limit?: number }): Promise<SearchResult>
}

export type SourceId = 'openlibrary' | 'archive' | 'gutenberg' | 'googlebooks'

/**
 * Merges results from several catalogues into one list.
 *
 * Deduplication matters more than it looks. Search "Meditations" across four
 * sources and the same book comes back four times; a reader scanning that list
 * has to work out which of the four is the one they can actually read. Matches
 * are folded together on title and first author, and the survivor is the copy
 * that can be imported — a downloadable edition is strictly more useful than a
 * catalogue entry for the same work, whichever source found it first.
 */
export function mergeResults(results: SearchResult[]): SearchResult {
  const byWork = new Map<string, DiscoveredBook>()
  let total = 0

  for (const result of results) {
    total += result.total
    for (const book of result.books) {
      const key = workKey(book)
      const existing = byWork.get(key)
      if (!existing || rank(book) > rank(existing)) byWork.set(key, book)
    }
  }

  return { books: [...byWork.values()], total }
}

/**
 * How useful a copy is, when the same work turns up twice.
 *
 * Importable beats borrowable beats metadata; a cover breaks the tie, because
 * between two otherwise equal entries the one that can be recognised on sight
 * is the better one to show.
 */
function rank(book: DiscoveredBook): number {
  const access = book.access === 'public' ? 4 : book.access === 'borrowable' ? 2 : 0
  return access + (book.coverUrl ? 1 : 0)
}

/**
 * The identity of a work, for folding duplicates.
 *
 * Title and first author only, stripped of punctuation, case and a leading
 * article. Editions, subtitles and translations are deliberately *not*
 * distinguished: the reader searching for "Meditations" wants one row for it,
 * not one per printing.
 */
export function workKey(book: DiscoveredBook): string {
  const title = normalise(book.title).replace(/^(the|a|an)\s+/, '')
  const author = normalise(book.authors[0] ?? '')
  return `${title}|${author}`
}

function normalise(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    // Strip combining marks, so "Émile" and "Emile" are the same work.
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
