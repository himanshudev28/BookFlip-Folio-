import { searchBooks as searchOpenLibrary } from '../openLibrary'
import { internetArchiveSource } from './internetArchive'
import { googleBooksSource } from './googleBooks'
import { mergeResults, type DiscoverySource, type SourceId } from '../source'
import { DiscoveryError, type SearchResult } from '../types'

/**
 * The catalogues Folio searches.
 *
 * Open Library leads because its data is open and it marks public-domain works
 * explicitly, which is what lets an import be offered without guessing at
 * rights. The Archive is the one with the deepest scanned collection and the
 * only one serving files a browser may actually fetch. Google Books is here for
 * recall — it knows about recent books the open catalogues do not.
 *
 * ## What is deliberately absent
 *
 * **Project Gutenberg.** Its API host was unreachable when this was written,
 * and more decisively its file endpoints send no `Access-Control-Allow-Origin`,
 * so a browser cannot fetch the books even when it can find them. An entry for
 * it would be a switch that never works. Almost the whole Gutenberg corpus is
 * mirrored on the Internet Archive, which does serve CORS, so it is reachable
 * here anyway.
 *
 * **Standard Ebooks.** Its OPDS feed answers 401 without credentials.
 *
 * Both are omitted for the same reason: a source that cannot work from a
 * browser is worse than no source, because it looks like a feature.
 */

const openLibrarySource: DiscoverySource = {
  id: 'openlibrary',
  name: 'Open Library',
  blurb: 'Open catalogue data. Marks which works are public domain.',
  homepage: 'https://openlibrary.org',
  canProvideFiles: true,
  search: (query, options) => searchOpenLibrary(query, options),
}

export const SOURCES: DiscoverySource[] = [openLibrarySource, internetArchiveSource, googleBooksSource]

export const DEFAULT_SOURCES: SourceId[] = ['openlibrary', 'archive']

export function sourceById(id: SourceId): DiscoverySource | undefined {
  return SOURCES.find((source) => source.id === id)
}

/**
 * Searches every enabled catalogue at once and folds the answers together.
 *
 * In parallel, and tolerant of failures: one catalogue being down, rate-limited
 * or slow must not empty the results. A partial answer from two of three
 * sources is a working search; refusing to show it because the third failed is
 * how one outage takes the whole feature with it.
 *
 * The only failure worth reporting is all of them failing at once — and if
 * every one failed by not reaching the network, that is being offline, which
 * the UI says differently.
 */
export async function searchSources(
  query: string,
  enabled: SourceId[],
  options: { signal?: AbortSignal; limit?: number } = {},
): Promise<SearchResult> {
  const active = enabled.map(sourceById).filter((s): s is DiscoverySource => s !== undefined)
  if (active.length === 0) return { books: [], total: 0 }

  const settled = await Promise.allSettled(
    active.map((source) => source.search(query, options)),
  )

  const ok: SearchResult[] = []
  const failures: DiscoveryError[] = []

  for (const outcome of settled) {
    if (outcome.status === 'fulfilled') {
      ok.push(outcome.value)
    } else {
      // An abort is this search being superseded, not a source failing.
      if ((outcome.reason as Error)?.name === 'AbortError') throw outcome.reason
      failures.push(
        outcome.reason instanceof DiscoveryError
          ? outcome.reason
          : new DiscoveryError('A source could not be reached.'),
      )
    }
  }

  if (ok.length === 0 && failures.length > 0) {
    const offline = failures.every((failure) => failure.offline)
    throw new DiscoveryError(
      offline ? 'You are offline. Discovery needs a connection.' : failures[0].message,
      offline,
    )
  }

  return mergeResults(ok)
}
