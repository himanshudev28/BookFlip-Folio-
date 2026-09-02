import { reportNetworkFailure, reportNetworkSuccess } from '@/lib/connectivity'
import { DiscoveryError, type DiscoveredBook, type SearchResult } from './types'

/**
 * Open Library adapter (spec §21).
 *
 * Open Library is the primary source because its catalogue is open data and it
 * marks which works are genuinely public domain — which is what lets Folio
 * offer an import without guessing at rights. Nothing here scrapes, mirrors or
 * circumvents access controls: borrowable and restricted works are linked out
 * to their source, never downloaded.
 */

const BASE = 'https://openlibrary.org'
const BASE_IA = 'https://archive.org'
const COVERS = 'https://covers.openlibrary.org/b/id'

const FIELDS = [
  'key',
  'title',
  'author_name',
  'first_publish_year',
  'cover_i',
  'subject',
  'language',
  'ia',
  'ebook_access',
  'first_sentence',
].join(',')

/** Responses are cached for the session; paging back and forth is free. */
const cache = new Map<string, SearchResult>()

async function getJson(url: string, signal?: AbortSignal): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(url, { signal, headers: { Accept: 'application/json' } })
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err
    // A fetch that throws never reached the network. That is stronger evidence
    // of being offline than `navigator.onLine`, which stays true behind a
    // captive portal or a dead connection — so the failure itself is what
    // marks us offline, and the UI can say so honestly.
    reportNetworkFailure()
    throw new DiscoveryError('Could not reach Open Library.', true)
  }
  // The server answered, so the network is up even if this request 404s.
  reportNetworkSuccess()
  if (!response.ok) throw new DiscoveryError(`Open Library returned ${response.status}.`)
  return response.json()
}

interface RawDoc {
  key?: string
  title?: string
  author_name?: string[]
  first_publish_year?: number
  cover_i?: number
  subject?: string[]
  language?: string[]
  ia?: string[]
  ebook_access?: string
  first_sentence?: string[]
}

function toBook(doc: RawDoc): DiscoveredBook | null {
  if (!doc.key || !doc.title) return null

  const access =
    doc.ebook_access === 'public' ? 'public' : doc.ebook_access === 'borrowable' ? 'borrowable' : 'none'

  return {
    id: doc.key,
    source: 'openlibrary',
    title: doc.title,
    authors: doc.author_name ?? [],
    firstPublishYear: doc.first_publish_year ?? null,
    coverUrl: doc.cover_i ? `${COVERS}/${doc.cover_i}-M.jpg` : null,
    subjects: (doc.subject ?? []).slice(0, 8),
    languages: doc.language ?? [],
    description: doc.first_sentence?.[0] ?? '',
    sourceUrl: `${BASE}${doc.key}`,
    access,
    // Only public-domain works get an importable identifier attached; a
    // borrowable scan must never be turned into a download.
    iaId: access === 'public' ? (doc.ia?.[0] ?? null) : null,
  }
}

export async function searchBooks(
  query: string,
  { signal, limit = 24 }: { signal?: AbortSignal; limit?: number } = {},
): Promise<SearchResult> {
  const q = query.trim()
  if (!q) return { books: [], total: 0 }

  const key = `q:${q}:${limit}`
  const hit = cache.get(key)
  if (hit) return hit

  const url = `${BASE}/search.json?q=${encodeURIComponent(q)}&limit=${limit}&fields=${FIELDS}`
  const json = (await getJson(url, signal)) as { docs?: RawDoc[]; numFound?: number }

  const result: SearchResult = {
    books: (json.docs ?? []).map(toBook).filter((b): b is DiscoveredBook => b !== null),
    total: json.numFound ?? 0,
  }
  cache.set(key, result)
  return result
}

export async function browseSubject(
  subject: string,
  { signal, limit = 18 }: { signal?: AbortSignal; limit?: number } = {},
): Promise<SearchResult> {
  const key = `s:${subject}:${limit}`
  const hit = cache.get(key)
  if (hit) return hit

  // The subjects endpoint returns richer, better-curated shelves than a
  // keyword search for the same word does.
  const url = `${BASE}/subjects/${encodeURIComponent(subject)}.json?limit=${limit}`
  const json = (await getJson(url, signal)) as {
    works?: Array<{
      key?: string
      title?: string
      authors?: Array<{ name?: string }>
      first_publish_year?: number
      cover_id?: number
      subject?: string[]
      ia?: string
      public_scan?: boolean
      lending_edition?: string
    }>
    work_count?: number
  }

  const books = (json.works ?? [])
    .map((w): DiscoveredBook | null => {
      if (!w.key || !w.title) return null
      const access = w.public_scan ? 'public' : w.lending_edition ? 'borrowable' : 'none'
      return {
        id: w.key,
        source: 'openlibrary',
        title: w.title,
        authors: (w.authors ?? []).map((a) => a.name ?? '').filter(Boolean),
        firstPublishYear: w.first_publish_year ?? null,
        coverUrl: w.cover_id ? `${COVERS}/${w.cover_id}-M.jpg` : null,
        subjects: (w.subject ?? []).slice(0, 8),
        languages: [],
        description: '',
        sourceUrl: `${BASE}${w.key}`,
        access,
        iaId: access === 'public' ? (w.ia ?? null) : null,
      }
    })
    .filter((b): b is DiscoveredBook => b !== null)

  const result: SearchResult = { books, total: json.work_count ?? books.length }
  cache.set(key, result)
  return result
}

/** Longer description from the work record, fetched only when a detail opens. */
export async function fetchDescription(workKey: string, signal?: AbortSignal): Promise<string> {
  try {
    const json = (await getJson(`${BASE}${workKey}.json`, signal)) as {
      description?: string | { value?: string }
    }
    const d = json.description
    return typeof d === 'string' ? d : (d?.value ?? '')
  } catch {
    return '' // a missing blurb is not worth surfacing as an error
  }
}

/**
 * Resolves the downloadable PDF for a public-domain scan on the Internet
 * Archive, or null if there isn't one.
 *
 * Two details matter here, both learned the hard way:
 *
 *  - The file is fetched through `cors.archive.org`, the Archive's own
 *    CORS-enabled host. The familiar `archive.org/download/…` URL sends no
 *    `Access-Control-Allow-Origin`, so a browser fetch of it always fails.
 *    This is a sanctioned first-party endpoint, not a proxy around a
 *    restriction.
 *  - The filename is read from the item's metadata rather than assumed to be
 *    `{id}.pdf`. Many items name their scan differently or only publish a
 *    grayscale edition, and guessing yields a 404.
 *
 * This is the only place in Folio that turns a discovery result into a
 * download, and the public-domain check guarding it is why that is safe.
 */
export async function resolvePublicPdf(
  book: DiscoveredBook,
  signal?: AbortSignal,
): Promise<{ url: string; bytes: number } | null> {
  if (book.access !== 'public' || !book.iaId) return null

  try {
    const meta = (await getJson(`${BASE_IA}/metadata/${book.iaId}`, signal)) as {
      files?: Array<{ name?: string; size?: string; format?: string }>
    }
    const pdfs = (meta.files ?? []).filter((f) => f.name?.toLowerCase().endsWith('.pdf'))
    if (pdfs.length === 0) return null

    // Prefer the full-colour text PDF; the grayscale edition is a fallback.
    const chosen = pdfs.find((f) => f.format === 'Text PDF') ?? pdfs[0]
    if (!chosen.name) return null

    return {
      url: `https://cors.archive.org/cors/${book.iaId}/${encodeURIComponent(chosen.name)}`,
      bytes: Number(chosen.size ?? 0),
    }
  } catch {
    return null
  }
}

/** True when this book is worth offering an import button for at all. */
export function looksImportable(book: DiscoveredBook): boolean {
  return book.access === 'public' && book.iaId !== null
}

export const SUBJECT_SHELVES = [
  { key: 'classics', label: 'Classics' },
  { key: 'fiction', label: 'Fiction' },
  { key: 'science', label: 'Science' },
  { key: 'technology', label: 'Technology' },
  { key: 'philosophy', label: 'Philosophy' },
  { key: 'history', label: 'History' },
  { key: 'business', label: 'Business' },
  { key: 'biography', label: 'Biography' },
  { key: 'self-help', label: 'Self Development' },
] as const
