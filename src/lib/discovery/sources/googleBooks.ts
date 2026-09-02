import { reportNetworkFailure, reportNetworkSuccess } from '@/lib/connectivity'
import { DiscoveryError, type DiscoveredBook, type SearchResult } from '../types'
import type { DiscoverySource } from '../source'

/**
 * Google Books adapter — metadata only, on purpose.
 *
 * Google's catalogue is the best of these at knowing that a recent book exists
 * and at getting its title, author and cover right, which is exactly what the
 * open catalogues are weakest at. So it earns its place for *finding* books.
 *
 * It cannot supply files. Even for volumes Google marks as full public domain,
 * the download endpoints are session-bound and send no CORS headers, so a
 * browser fetch of them fails. Rather than offer an import button that cannot
 * work, every result from here is reported as `access: 'none'` and links out to
 * Google Books. A reader who finds a public-domain book this way will usually
 * find the same book importable from the Internet Archive in the same list.
 */

const SEARCH = 'https://www.googleapis.com/books/v1/volumes'

interface RawVolume {
  id?: string
  volumeInfo?: {
    title?: string
    subtitle?: string
    authors?: string[]
    publishedDate?: string
    description?: string
    categories?: string[]
    language?: string
    infoLink?: string
    imageLinks?: { thumbnail?: string; smallThumbnail?: string }
  }
}

function toBook(volume: RawVolume): DiscoveredBook | null {
  const info = volume.volumeInfo
  if (!volume.id || !info?.title) return null

  const year = Number((info.publishedDate ?? '').slice(0, 4))
  // Google serves thumbnails over http in some records and with a curl=1 edge
  // parameter that adds a page-curl graphic to the image.
  const cover = (info.imageLinks?.thumbnail ?? info.imageLinks?.smallThumbnail ?? '')
    .replace(/^http:/, 'https:')
    .replace(/&edge=curl/, '')

  return {
    id: `gb:${volume.id}`,
    source: 'googlebooks',
    title: info.subtitle ? `${info.title}: ${info.subtitle}` : info.title,
    authors: info.authors ?? [],
    firstPublishYear: Number.isFinite(year) && year > 0 ? year : null,
    coverUrl: cover || null,
    subjects: (info.categories ?? []).slice(0, 8),
    languages: info.language ? [info.language] : [],
    description: (info.description ?? '').trim(),
    sourceUrl: info.infoLink ?? `https://books.google.com/books?id=${volume.id}`,
    access: 'none',
    iaId: null,
  }
}

async function search(
  query: string,
  { signal, limit = 24 }: { signal?: AbortSignal; limit?: number } = {},
): Promise<SearchResult> {
  const q = query.trim()
  if (!q) return { books: [], total: 0 }

  const params = new URLSearchParams({
    q,
    // 40 is the API's ceiling; asking for more is an error rather than a clamp.
    maxResults: String(Math.min(40, limit)),
    printType: 'books',
  })

  let response: Response
  try {
    response = await fetch(`${SEARCH}?${params}`, { signal, headers: { Accept: 'application/json' } })
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err
    reportNetworkFailure()
    throw new DiscoveryError('Could not reach Google Books.', true)
  }
  reportNetworkSuccess()

  // Google rate-limits anonymous callers per address. That is a busy shared
  // network, not a broken feature, and it should not read as one.
  if (response.status === 429) {
    throw new DiscoveryError('Google Books is rate-limiting this network. Try the other sources.')
  }
  if (!response.ok) throw new DiscoveryError(`Google Books returned ${response.status}.`)

  const json = (await response.json()) as { items?: RawVolume[]; totalItems?: number }
  const items = json.items ?? []

  return {
    books: items.map(toBook).filter((b): b is DiscoveredBook => b !== null),
    total: json.totalItems ?? items.length,
  }
}

export const googleBooksSource: DiscoverySource = {
  id: 'googlebooks',
  name: 'Google Books',
  blurb: 'Best at finding recent books. Links out — nothing to import.',
  homepage: 'https://books.google.com',
  canProvideFiles: false,
  search,
}
