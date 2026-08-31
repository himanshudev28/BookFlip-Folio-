/** A book as Discover understands it, independent of which source produced it. */
export interface DiscoveredBook {
  /** Stable source-scoped key, e.g. "/works/OL45804W". */
  id: string
  title: string
  authors: string[]
  firstPublishYear: number | null
  coverUrl: string | null
  subjects: string[]
  languages: string[]
  description: string
  /** Where the record lives, for "Open source". */
  sourceUrl: string
  /**
   * Whether a full text is legally available.
   *  - 'public'     : public domain / openly licensed — safe to import
   *  - 'borrowable' : lending only — link out, never download
   *  - 'none'       : metadata only
   */
  access: 'public' | 'borrowable' | 'none'
  /** Internet Archive identifier, present only for scanned/hosted texts. */
  iaId: string | null
}

export interface SearchResult {
  books: DiscoveredBook[]
  total: number
}

export class DiscoveryError extends Error {
  constructor(
    message: string,
    readonly offline: boolean = false,
  ) {
    super(message)
    this.name = 'DiscoveryError'
  }
}
