import type { PdfDocument, TextItemBox } from './PdfDocument'
import type { HighlightRect } from '@/types'

/**
 * Searching inside a book.
 *
 * A PDF has no text — it has positioned glyph runs. pdf.js hands those back as
 * `TextItemBox`es, and everything hard about search follows from the fact that
 * those runs are cut at the typesetter's convenience, not at word boundaries:
 * a change of font mid-sentence starts a new run, so "machine learning" is
 * routinely three runs, and a phrase the reader can plainly see on the page is
 * not a substring of anything.
 *
 * So the page is reassembled into one string first, with the gaps between runs
 * judged from their geometry, and matches are found in *that*. Each match is
 * then mapped back through the same offsets to the runs it covers, which is
 * what turns a string index into rectangles that can be drawn over the page.
 *
 * Results are normalised 0–1 to the page box, exactly as highlights are, so a
 * hit survives zoom, resize and re-render for the same reason a highlight does.
 */

export interface SearchSnippet {
  before: string
  match: string
  after: string
}

export interface SearchHit {
  /** Position in the whole book's results, in reading order. */
  index: number
  pageNumber: number
  /** Normalised to the page box, one per line the match runs across. */
  rects: HighlightRect[]
  snippet: SearchSnippet
}

export interface SearchProgress {
  pagesScanned: number
  pageCount: number
  done: boolean
}

export interface SearchOptions {
  signal?: AbortSignal
  /** Called as each page's results arrive, so the list fills as it scans. */
  onBatch?: (hits: SearchHit[], progress: SearchProgress) => void
  /**
   * Stops early. A reader looking for a phrase does not need result 4,000, and
   * a runaway query on a large book is otherwise several seconds of work whose
   * only product is a list nobody will scroll to the end of.
   */
  limit?: number
}

/** Characters of context shown either side of a match in the results list. */
const LEAD = 44
const TRAIL = 56

export class SearchCancelled extends Error {
  constructor() {
    super('search cancelled')
    this.name = 'SearchCancelled'
  }
}

/**
 * Scans the whole book for `query`.
 *
 * Cooperative: it yields to the browser between pages, so a search across a
 * 900-page book never blocks a page turn or freezes the panel it is filling.
 */
export async function searchBook(
  doc: PdfDocument,
  query: string,
  { signal, onBatch, limit = 500 }: SearchOptions = {},
): Promise<SearchHit[]> {
  const needle = normalise(query)
  const hits: SearchHit[] = []
  if (needle.length === 0) return hits

  const pageCount = doc.numPages

  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
    if (signal?.aborted) throw new SearchCancelled()

    let pageHits: SearchHit[] = []
    try {
      pageHits = await searchPage(doc, pageNumber, needle, hits.length, limit - hits.length)
    } catch {
      // One unreadable page is not a failed search. A damaged font or a broken
      // content stream should cost the reader that page's results, nothing more.
      pageHits = []
    }

    if (signal?.aborted) throw new SearchCancelled()
    hits.push(...pageHits)

    const done = pageNumber === pageCount || hits.length >= limit
    onBatch?.(pageHits, { pagesScanned: pageNumber, pageCount, done })
    if (hits.length >= limit) break

    // Hand the main thread back. Text extraction on a dense page is single-digit
    // milliseconds, but nine hundred of them back to back is a locked tab.
    if (pageNumber % 4 === 0) await yieldToBrowser()
  }

  return hits
}

async function searchPage(
  doc: PdfDocument,
  pageNumber: number,
  needle: string,
  startIndex: number,
  budget: number,
): Promise<SearchHit[]> {
  if (budget <= 0) return []

  const boxes = await doc.getTextBoxes(pageNumber)
  if (boxes.length === 0) return []

  const { text, spans } = flatten(boxes)
  const haystack = text.toLowerCase()
  if (!haystack.includes(needle)) return []

  // Fetched once the page is known to hold a match, and once per page rather
  // than once per hit: it is cached, but a page with forty matches should not
  // ask forty times.
  const size = await doc.getPageSize(pageNumber)

  const hits: SearchHit[] = []
  let from = 0
  while (hits.length < budget) {
    const at = haystack.indexOf(needle, from)
    if (at === -1) break
    const end = at + needle.length

    hits.push({
      index: startIndex + hits.length,
      pageNumber,
      rects: rectsFor(spans, boxes, at, end, size.width, size.height),
      snippet: snippetFor(text, at, end),
    })

    // Overlapping matches are not what anyone means by "12 results".
    from = end
  }

  return hits
}

interface Span {
  box: number
  /** Half-open range this box occupies in the flattened string. */
  start: number
  end: number
}

/**
 * Reassembles a page's runs into one string, deciding where words end.
 *
 * The judgement is geometric, because the text itself does not say. Two runs
 * on different lines are separated; so are two runs with a visible gap between
 * them. Two runs that simply abut — the common case, a style change inside a
 * word or between two words that already carry their own spacing — are joined
 * with nothing, because inserting a space there would break the very phrase
 * the reader is looking for.
 *
 * Whitespace is collapsed to single spaces on the way in, and the query is
 * collapsed the same way. Without that, a phrase broken across a line break or
 * set with a double space would not be found at all — and it is exactly the
 * phrases a reader searches for that get broken across lines. Collapsing here,
 * while the offsets are being built, is what keeps the spans consistent with
 * the string actually searched, so a match can still be mapped back to
 * rectangles afterwards.
 */
function flatten(boxes: TextItemBox[]): { text: string; spans: Span[] } {
  const parts: string[] = []
  const spans: Span[] = []
  let offset = 0

  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i]
    const piece = collapse(box.text)
    if (piece.length === 0) continue

    const previous = boxes[i - 1]
    if (previous && offset > 0 && needsSeparator(previous, box)) {
      parts.push(' ')
      offset += 1
    }

    spans.push({ box: i, start: offset, end: offset + piece.length })
    parts.push(piece)
    offset += piece.length
  }

  return { text: parts.join(''), spans }
}

function needsSeparator(previous: TextItemBox, box: TextItemBox): boolean {
  if (/\s$/.test(previous.text) || /^\s/.test(box.text)) return false

  // A new line. Compared against half the line height rather than zero,
  // because runs on the same line drift by a fraction of a point.
  const lineHeight = Math.max(previous.height, box.height)
  if (Math.abs(box.top - previous.top) > lineHeight * 0.5) return true

  // A visible gap on the same line. Under a quarter of the line height is
  // kerning, not a space.
  const gap = box.left - (previous.left + previous.width)
  return gap > lineHeight * 0.25
}

/**
 * Rectangles covering a match, one per run it crosses.
 *
 * Within a run the position is interpolated by character count. That is an
 * approximation — the run may be proportionally spaced — but it is the same
 * approximation every PDF viewer makes for its find highlighting, and it is
 * accurate to well within the height of a line, which is all a highlight
 * behind text needs to be.
 */
function rectsFor(
  spans: Span[],
  boxes: TextItemBox[],
  start: number,
  end: number,
  pageWidth: number,
  pageHeight: number,
): HighlightRect[] {
  const rects: HighlightRect[] = []
  if (pageWidth <= 0 || pageHeight <= 0) return rects

  for (const span of spans) {
    if (span.end <= start || span.start >= end) continue
    const box = boxes[span.box]
    // The span's own length, not the box's raw text: whitespace was collapsed
    // on the way in, and measuring against the raw text would slide every
    // rectangle on any run that carried a double space.
    const length = span.end - span.start
    if (length === 0 || box.width <= 0) continue

    const charStart = Math.max(0, start - span.start)
    const charEnd = Math.min(length, end - span.start)
    if (charEnd <= charStart) continue

    const perChar = box.width / length
    rects.push({
      x: (box.left + charStart * perChar) / pageWidth,
      y: box.top / pageHeight,
      width: ((charEnd - charStart) * perChar) / pageWidth,
      height: box.height / pageHeight,
    })
  }

  return mergeAdjacent(rects)
}

/**
 * Joins rectangles that are on the same line and touching.
 *
 * A match spanning three runs of one line is three rectangles with hairline
 * seams between them, and against a translucent highlight those seams are
 * visible as vertical stripes.
 */
function mergeAdjacent(rects: HighlightRect[]): HighlightRect[] {
  if (rects.length < 2) return rects
  const out: HighlightRect[] = [rects[0]]

  for (let i = 1; i < rects.length; i++) {
    const rect = rects[i]
    const last = out[out.length - 1]
    const sameLine = Math.abs(rect.y - last.y) < last.height * 0.5
    const touching = rect.x - (last.x + last.width) < last.height * 0.4

    if (sameLine && touching && rect.x >= last.x) {
      last.width = Math.max(last.width, rect.x + rect.width - last.x)
      last.height = Math.max(last.height, rect.height)
    } else {
      out.push(rect)
    }
  }

  return out
}

function snippetFor(text: string, start: number, end: number): SearchSnippet {
  const from = Math.max(0, start - LEAD)
  const to = Math.min(text.length, end + TRAIL)

  const before = collapse(text.slice(from, start))
  const after = collapse(text.slice(end, to))

  return {
    before: (from > 0 ? '…' : '') + before,
    match: collapse(text.slice(start, end)),
    after: after + (to < text.length ? '…' : ''),
  }
}

function collapse(value: string): string {
  return value.replace(/\s+/g, ' ')
}

function normalise(query: string): string {
  return collapse(query).trim().toLowerCase()
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}
