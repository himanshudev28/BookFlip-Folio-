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
  pageCount: number
  category: string
  tags: string[]
  createdAt: ISODate
  updatedAt: ISODate
  lastOpenedAt: ISODate | null
  currentPage: number
  /** 0–1. Derived from currentPage/pageCount but stored so sorting is cheap. */
  progress: number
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
