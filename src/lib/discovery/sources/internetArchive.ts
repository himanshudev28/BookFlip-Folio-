import { reportNetworkFailure, reportNetworkSuccess } from '@/lib/connectivity'
import { DiscoveryError, type DiscoveredBook, type SearchResult } from '../types'
import type { DiscoverySource } from '../source'

/**
 * Internet Archive adapter.
 *
 * The Archive's scanned-text collection is the deepest of the sources here, and
 * it is the one that actually serves files a browser can fetch: `cors.archive.org`
 * exists precisely so web clients can read them, which is why an import works
 * from here and would not from most catalogues.
 *
 * The query is constrained to `NOT access-restricted-item:true`. That single
 * clause is what keeps this legitimate — the Archive holds a great deal of
 * material that is lending-only, and it marks it. Asking only for unrestricted
 * items means nothing borrowable is ever offered as a download, rather than
 * offering it and hoping the fetch fails.
 */

const SEARCH = 'https://archive.org/advancedsearch.php'

interface RawDoc {
  identifier?: string
  title?: string | string[]
  creator?: string | string[]
  year?: number | string
  language?: string | string[]
  description?: string | string[]
  subject?: string | string[]
}

function first(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? ''
  return value ?? ''
}

function list(value: string | string[] | undefined): string[] {
  if (Array.isArray(value)) return value.filter(Boolean)
  return value ? [value] : []
}

function toBook(doc: RawDoc): DiscoveredBook | null {
  const id = doc.identifier
  const title = first(doc.title).trim()
  if (!id || !title) return null

  const year = Number(doc.year)

  return {
    id: `ia:${id}`,
    source: 'archive',
    title,
    authors: list(doc.creator),
    firstPublishYear: Number.isFinite(year) && year > 0 ? year : null,
    // The Archive renders a cover from the scan itself, so there is one for
    // essentially every item — no separate cover lookup is needed.
    coverUrl: `https://archive.org/services/img/${encodeURIComponent(id)}`,
    subjects: list(doc.subject).slice(0, 8),
    languages: list(doc.language),
    description: first(doc.description).trim(),
    sourceUrl: `https://archive.org/details/${encodeURIComponent(id)}`,
    // Everything this adapter asks for is unrestricted, by construction.
    access: 'public',
    iaId: id,
  }
}

async function search(
  query: string,
  { signal, limit = 24 }: { signal?: AbortSignal; limit?: number } = {},
): Promise<SearchResult> {
  const q = query.trim()
  if (!q) return { books: [], total: 0 }

  // Quoted so a multi-word query is one phrase rather than a loose OR, which on
  // a collection this size is the difference between the book and 40,000 others.
  const lucene = `(title:("${escape(q)}") OR creator:("${escape(q)}")) AND mediatype:texts AND NOT access-restricted-item:true`

  const params = new URLSearchParams({ q: lucene, rows: String(limit), page: '1', output: 'json' })
  for (const field of ['identifier', 'title', 'creator', 'year', 'language', 'description', 'subject']) {
    params.append('fl[]', field)
  }

  let response: Response
  try {
    response = await fetch(`${SEARCH}?${params}`, { signal, headers: { Accept: 'application/json' } })
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err
    reportNetworkFailure()
    throw new DiscoveryError('Could not reach the Internet Archive.', true)
  }
  reportNetworkSuccess()
  if (!response.ok) throw new DiscoveryError(`The Internet Archive returned ${response.status}.`)

  const json = (await response.json()) as { response?: { docs?: RawDoc[]; numFound?: number } }
  const docs = json.response?.docs ?? []

  return {
    books: docs.map(toBook).filter((b): b is DiscoveredBook => b !== null),
    total: json.response?.numFound ?? docs.length,
  }
}

/** Lucene needs its quotes and backslashes escaped, or a title with an apostrophe 500s. */
function escape(value: string): string {
  return value.replace(/["\\]/g, ' ')
}

export const internetArchiveSource: DiscoverySource = {
  id: 'archive',
  name: 'Internet Archive',
  blurb: 'Scanned books and texts. Public-domain items can be imported.',
  homepage: 'https://archive.org',
  canProvideFiles: true,
  search,
}
