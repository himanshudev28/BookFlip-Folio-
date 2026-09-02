import type { SourceId } from '@/lib/discovery/source'
/**
 * Folio domain types.
 *
 * These mirror the IndexedDB schema in `src/lib/db/schema.ts` one-for-one.
 * Anything persisted must be structured-cloneable — no class instances, no
 * functions, no object URLs (those are derived at read time and revoked).
 */

export type BookId = string
export type ISODate = number // epoch ms; sortable and cloneable

/** Reading progress lives on the book so the shelf can render it without a join. */
export interface Book {
  id: BookId
  title: string
  author: string
  description: string
  /** Cover thumbnail as a Blob. Never a data URI — those bloat IndexedDB. */
  cover: Blob | null
  /** The PDF itself. Never read into React state; passed to pdf.js as an ArrayBuffer. */
  fileBlob: Blob
  fileName: string
  fileSize: number
  /**
   * Content fingerprint, used to notice the same PDF being added twice.
   *
   * Optional because books imported before duplicate detection existed do not
   * have one, and rehashing an entire library on startup to give them one would
   * be a great deal of work for a convenience. They are filled in lazily
   * instead, when a new import is the same size as one of them and it becomes
   * worth asking. See `lib/pdf/fingerprint.ts`.
   */
  contentHash?: string
  pageCount: number
  category: string
  tags: string[]
  /**
   * Collections this book has been filed into, by id.
   *
   * A list on the book rather than a join table: one book belongs to many
   * collections, and both questions the shelf actually asks — "what is in this
   * collection" and "what is this book filed under" — are answered from here,
   * the first by a multi-entry index and the second for free. A join table
   * would answer the first no faster and turn the second into a query.
   */
  collectionIds: string[]
  createdAt: ISODate
  updatedAt: ISODate
  lastOpenedAt: ISODate | null
  currentPage: number
  /** 0–1. Derived from currentPage/pageCount but stored so sorting is cheap. */
  progress: number
  /**
   * Where on `currentPage` the reader actually was, as a fraction of one
   * page's pitch, signed and roughly within ±1.
   *
   * A page number alone is not the place someone stopped reading: in the
   * scrolling view a page is several screens tall, and returning to its top
   * throws away everything they had already read of it. Zero in the paged
   * views, where the page *is* the position.
   */
  readingOffset: number
  /**
   * When the reader finished it, or null.
   *
   * Stored rather than derived from `progress`, because reaching the last page
   * and being done with a book are different events: reference books are
   * finished without their index, and a book can be set aside for good at 60%.
   * Reaching the end sets this on its own; the shelf menu can set or clear it.
   */
  finishedAt: ISODate | null
  /**
   * The reader's own arrangement of the shelf.
   *
   * A float, not an index, so dropping a book between two others is one write
   * to one row instead of renumbering everything after it. Seeded from
   * `createdAt`, so an untouched shelf is in the order books arrived.
   */
  shelfOrder: number
}

/**
 * A shelf the reader made.
 *
 * Only their own collections live here. "Currently reading", "Finished" and
 * "Want to read" are not rows — they are questions about the books, answered in
 * `src/lib/collections.ts`, and storing them would mean asking someone to file
 * a book they had just finished reading.
 */
export interface Collection {
  id: string
  name: string
  /** Index into the binding-cloth palette; gives the shelf a spine colour. */
  hue: number
  /** Fractional sort key, for the same reason as `Book.shelfOrder`. */
  order: number
  createdAt: ISODate
  updatedAt: ISODate
}

/** The shelf never needs the PDF bytes; this is what list views select. */
export type BookSummary = Omit<Book, 'fileBlob'>

export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink'

/**
 * Highlight anchoring.
 *
 * Rects are normalised to the *unscaled* PDF page box (0–1 on both axes), so a
 * highlight survives zoom, device pixel ratio changes and re-renders. The text
 * and the text-item index range are kept as a secondary anchor for repair if
 * the geometry ever drifts.
 */
export interface HighlightRect {
  x: number
  y: number
  width: number
  height: number
}

export interface Highlight {
  id: string
  bookId: BookId
  pageNumber: number
  text: string
  color: HighlightColor
  position: {
    rects: HighlightRect[]
    /** Index range into the page's text items, for anchor repair. */
    startItem: number
    endItem: number
  }
  note: string
  createdAt: ISODate
}

export interface Bookmark {
  id: string
  bookId: BookId
  pageNumber: number
  label: string
  createdAt: ISODate
}

/* ---------------------------------------------------------------------------
   Freehand annotation (pen / highlighter). Distinct from `Highlight`, which
   anchors to selected *text*; a stroke is ink laid on the page and works on
   scanned books where there is no text layer at all.
--------------------------------------------------------------------------- */

export type AnnotationTool = 'pen' | 'highlighter'
export type InkColor = 'ink' | 'red' | 'blue' | 'green' | 'yellow'

export interface StrokePoint {
  /** Normalised to the unscaled page box, so ink survives zoom and resize. */
  x: number
  y: number
}

export interface Annotation {
  id: string
  bookId: BookId
  pageNumber: number
  tool: AnnotationTool
  color: InkColor
  /** Stroke width as a fraction of page width, so it scales with the page. */
  width: number
  points: StrokePoint[]
  createdAt: ISODate
}

/**
 * One day's reading of one book.
 *
 * Aggregated per book per day rather than stored as raw sessions. A session log
 * grows without limit for a lifetime of reading and answers no question the
 * journal actually asks — every figure on that page is a sum over days. This
 * is at most one row per book per day, and it is already the shape the answers
 * come in.
 *
 * `date` is the reader's own local day as `YYYY-MM-DD`, not a UTC instant: a
 * journal that moved someone's late-night reading to tomorrow because they are
 * east of Greenwich would be wrong about the one thing it exists to record.
 */
export interface ReadingDay {
  /** `${bookId}:${date}` — one row per book per day, so recording is a put. */
  id: string
  bookId: string
  date: string
  /** Seconds actually spent reading. Idle time is not counted; see useReadingClock. */
  seconds: number
  /** Times the reader moved to a different page. */
  pagesTurned: number
  /**
   * The span of the book covered that day — "pages 187 → 214".
   *
   * The lowest and highest page the reader was actually on, not the first and
   * last in time: someone who reads to 214, flips back to check page 190 and
   * closes the book did not read "214 → 190". Null on rows written before the
   * timeline existed, and on a day where nothing was opened.
   */
  firstPage: number | null
  lastPage: number | null
}

/**
 * An idea, kept.
 *
 * Deliberately not `Highlight.note`, which is a margin note written against one
 * passage and belongs to it. A note here is a thought of the reader's own: it
 * has a title, it outlives the passage that provoked it, and — the whole point
 * of the separate area — it can sit alongside notes from a different book
 * entirely. `bookId` is therefore nullable; an idea that came from nowhere in
 * particular is still an idea.
 */
export interface Note {
  id: string
  title: string
  body: string
  bookId: BookId | null
  pageNumber: number | null
  /**
   * The book's title as it stood when the note was written.
   *
   * Copied rather than joined, and that is the point: a note outlives the book
   * it came from (see `booksRepo.remove`). A citation whose source silently
   * became "Removed book" is a quotation nobody can place any more, which is
   * most of what made it worth keeping.
   */
  sourceTitle: string
  /** The passage it grew out of, quoted. Empty when it grew out of nothing. */
  sourceText: string
  tags: string[]
  createdAt: ISODate
  updatedAt: ISODate
}

/**
 * A binary the reader supplied that is not a book — at present only their own
 * backdrop image. Keyed by a well-known id rather than a generated one, so
 * replacing an asset is a `put`, not a lookup-then-delete.
 */
export interface StoredAsset {
  id: 'backdrop'
  blob: Blob
  createdAt: ISODate
}

export type ThemeMode = 'light' | 'dark' | 'system'
/**
 * `scroll` is not a third way of laying out a book — it is the choice to stop
 * treating the PDF as one. Technical documents are read by scanning up and
 * down, and a page-turn between every screenful of a reference manual is an
 * obstacle rather than a pleasure.
 */
export type PageMode = 'single' | 'double' | 'scroll'
export type PaperMode = 'paper' | 'warm' | 'dark'
export type AnimationMode = 'realistic' | 'reduced' | 'off'
/**
 * *How* a page turns, as opposed to `AnimationMode`, which is how much motion
 * the reader wants at all. The two are independent: reduce-motion plays the
 * chosen style plainly rather than replacing it. See `src/lib/flip.ts`.
 */
export type FlipStyle = 'curl' | 'hard' | 'slide' | 'premium'
export type ReadingDirection = 'ltr' | 'rtl'
export type ZoomMode = 'fit-width' | 'fit-page' | 'custom'
export type ChromeMode = 'always' | 'auto-hide'
/**
 * The surface the book is shown resting on.
 *
 * `none` falls back to the flat ground colour the paper mode already picks —
 * which is what the reader looked like before backdrops existed, and so is
 * always one tap away. `custom` means the reader supplied their own image; the
 * bytes live in IndexedDB like everything else they own, never on a server.
 */
export type BackdropId = 'none' | 'walnut' | 'linen' | 'slate' | 'dusk' | 'custom'

/**
 * How the library is drawn.
 *
 * Three genuinely different readings of the same shelf, not three densities of
 * one: `shelf` is the books stood up spine-out as they would be in a room,
 * `grid` is their covers, and `list` is the one that stays usable at four
 * hundred books, where covers have stopped being how you find anything.
 */
/**
 * Room tone for reading, off by default.
 *
 * Every one of these is synthesised in `src/lib/ambience.ts` rather than
 * streamed or bundled as audio. That is not a shortcut: a reading app whose
 * defining promise is that it works with the Wi-Fi off cannot have a feature
 * that goes silent the moment it does, and four minutes of loopable rain is
 * several megabytes that every reader would pay for in their precache whether
 * or not they ever turn it on.
 */
export type AmbienceId = 'none' | 'rain' | 'fire' | 'library' | 'cafe'

export type ShelfView = 'shelf' | 'grid' | 'list'

/**
 * `manual` is the reader's own arrangement — see `Book.shelfOrder`. It is the
 * only order a drag can rearrange, and dragging a book into place switches to
 * it, because rearranging a list sorted by title is a request the shelf cannot
 * honour and should not pretend to.
 */
export type LibrarySort = 'added' | 'recent' | 'title' | 'author' | 'progress' | 'manual'

export interface Settings {
  /** Singleton row. */
  id: 'settings'
  theme: ThemeMode
  pageMode: PageMode
  paperMode: PaperMode
  animationMode: AnimationMode
  flipStyle: FlipStyle
  readingDirection: ReadingDirection
  zoomMode: ZoomMode
  customZoom: number
  chromeMode: ChromeMode
  /** Page-turn sound, 0 = silent. */
  soundVolume: number
  /**
   * The choreographed sequences, on or off (spec §38).
   *
   * Deliberately its own switch rather than a fourth step on `animationMode`.
   * That control is about how much motion the reader can tolerate and it
   * governs the page turn, the hovers, every transition in the app. This one
   * governs only the set pieces — a book landing on the shelf, a cover opening
   * into the reader, a highlight drawn on like a marker — which are the parts
   * someone may simply find slow once they have seen them a hundred times,
   * while still wanting everything else to move.
   *
   * A reader who has asked their system for reduced motion never sees these,
   * whatever this says. Accessibility is not a preference this can outvote.
   */
  advancedMotion: boolean
  /** Room tone while reading. `none` — silence — is the default. */
  ambience: AmbienceId
  ambienceVolume: number
  shelfView: ShelfView
  librarySort: LibrarySort
  /**
   * Which catalogues Discover searches.
   *
   * A list rather than a single choice: searching several at once is the point
   * of the abstraction, and the reader turning one off is usually turning off a
   * source of noise rather than choosing a favourite.
   */
  discoverySources: SourceId[]
  backdrop: BackdropId
  /**
   * How far the backdrop is veiled toward the ground colour, 0–1. The book is
   * the subject; this is the dial that keeps a busy photograph from competing
   * with it, and it is why a custom image never has to be "the right kind" of
   * image to be usable.
   */
  backdropDim: number
  /** Set once the user dismisses the install prompt, so it never nags. */
  installPromptDismissedAt: ISODate | null
  recentSearches: string[]
  /**
   * Which generation of shipped defaults this row has been brought up to.
   *
   * A settings row is written whole, so a reader who once changed the volume
   * is carrying a frozen copy of every default that existed that day. Without
   * this marker there is no way to tell "chose it" from "was handed it", and
   * an improved default would only ever reach people who had never touched
   * the settings at all. See `applyDefaultUpgrades` in `db/settingsRepo.ts`.
   */
  defaultsVersion: number
}
