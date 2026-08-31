import { openPdf, type PDFDocumentProxy, type PDFPageProxy } from './pdfjs'

export interface PdfStats {
  cachedPages: number
  cacheBytes: number
  budget: number
  queued: number
  rendering: boolean
}

export interface RenderedPage {
  pageNumber: number
  /** Owned by this service. Consumers adopt it into the DOM; they must not mutate or destroy it. */
  canvas: HTMLCanvasElement
  /** CSS pixels. The canvas backing store is this multiplied by the device pixel ratio. */
  cssWidth: number
  cssHeight: number
  scale: number
}

export interface PageSize {
  width: number
  height: number
}

interface CacheEntry extends RenderedPage {
  bytes: number
}

interface QueueItem {
  key: string
  pageNumber: number
  scale: number
  priority: number
  resolve: (page: RenderedPage) => void
  reject: (err: unknown) => void
}

/** Thrown when a request is superseded; callers treat it as "don't care any more". */
export class RenderCancelled extends Error {
  constructor() {
    super('render cancelled')
    this.name = 'RenderCancelled'
  }
}

function isCancellation(err: unknown): boolean {
  return (
    err instanceof RenderCancelled ||
    (typeof err === 'object' && err !== null && (err as { name?: string }).name === 'RenderingCancelledException')
  )
}

/**
 * Budget for cached page bitmaps.
 *
 * A two-page spread at 1000pt wide on a 2x display is roughly 22MB of canvas
 * *each*. Holding an unbounded cache of those is how a PDF reader ends up
 * consuming 2GB and getting killed on mobile. `deviceMemory` is only exposed
 * by Chromium, so the conservative default matters.
 */
function computeBudget(): number {
  const gb = (navigator as { deviceMemory?: number }).deviceMemory ?? 4
  return Math.round(Math.min(384, Math.max(96, gb * 40)) * 1024 * 1024)
}

/**
 * Owns a PDF and everything rasterised from it.
 *
 * This is deliberately plain TypeScript with no React import. The reader's
 * animation layer talks to it by page *number* and receives canvases it
 * adopts into the DOM — bitmaps never enter React state, and a page turn never
 * re-renders the tree (spec §27, §28).
 *
 * Three things make it survive large books:
 *  - one rasterisation at a time, so a burst of turns cannot thrash the main
 *    thread with eight concurrent renders;
 *  - a priority queue, so the page the user is actually looking at jumps ahead
 *    of prefetches queued a moment earlier;
 *  - an LRU byte budget with a pinned window, so scrolling never evicts the
 *    pages currently on screen.
 */
export class PdfDocument {
  private doc: PDFDocumentProxy
  private cache = new Map<string, CacheEntry>()
  private cacheBytes = 0
  private budget = computeBudget()

  private queue: QueueItem[] = []
  private inflight: { key: string; task: { cancel(): void } | null } | null = null
  private pending = new Map<string, Promise<RenderedPage>>()

  private pageSizes = new Map<number, PageSize>()
  private textCache = new Map<number, TextItemBox[]>()
  private pinned = new Set<number>()
  private destroyed = false

  readonly numPages: number

  private constructor(doc: PDFDocumentProxy) {
    this.doc = doc
    this.numPages = doc.numPages
  }

  static async open(blob: Blob): Promise<PdfDocument> {
    return new PdfDocument(await openPdf(blob))
  }

  /** Unscaled page box, cached — the reader asks for this on every resize. */
  async getPageSize(pageNumber: number): Promise<PageSize> {
    const hit = this.pageSizes.get(pageNumber)
    if (hit) return hit
    const page = await this.doc.getPage(pageNumber)
    const vp = page.getViewport({ scale: 1 })
    const size = { width: vp.width, height: vp.height }
    this.pageSizes.set(pageNumber, size)
    return size
  }

  /**
   * Pages that must not be evicted — normally the visible spread and its
   * immediate neighbours. Anything outside becomes eviction fodder.
   */
  pin(pageNumbers: number[]): void {
    this.pinned = new Set(pageNumbers)
  }

  /** Synchronous cache peek, so a page already rendered can be shown with no flash. */
  peek(pageNumber: number, scale: number): RenderedPage | null {
    const entry = this.cache.get(key(pageNumber, scale))
    if (!entry) return null
    this.touch(key(pageNumber, scale), entry)
    return entry
  }

  /**
   * Requests a rasterised page. Higher `priority` renders first; the page the
   * user is looking at should always outrank a prefetch.
   */
  requestPage(pageNumber: number, scale: number, priority = 0): Promise<RenderedPage> {
    if (this.destroyed) return Promise.reject(new RenderCancelled())
    const k = key(pageNumber, scale)

    const cached = this.cache.get(k)
    if (cached) {
      this.touch(k, cached)
      return Promise.resolve(cached)
    }

    // Coalesce duplicate requests — the spread and the prefetcher routinely ask
    // for the same page in the same tick.
    const existing = this.pending.get(k)
    if (existing) return existing

    const promise = new Promise<RenderedPage>((resolve, reject) => {
      this.queue.push({ key: k, pageNumber, scale, priority, resolve, reject })
      this.queue.sort((a, b) => b.priority - a.priority)
    })
    this.pending.set(k, promise)
    void this.pump()
    return promise
  }

  /** Queues neighbours at low priority so a turn lands on an already-drawn page. */
  prefetch(pageNumbers: number[], scale: number): void {
    for (const n of pageNumbers) {
      if (n < 1 || n > this.numPages) continue
      if (this.cache.has(key(n, scale))) continue
      void this.requestPage(n, scale, -1).catch(() => {
        /* a cancelled prefetch is not an error */
      })
    }
  }

  /**
   * Drops queued work for pages no longer wanted, and cancels the in-flight
   * render if it is one of them. This is what keeps a fast flick through
   * twenty pages from rendering all twenty.
   */
  cancelExcept(keepPages: Set<number>): void {
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const item = this.queue[i]
      if (!keepPages.has(item.pageNumber)) {
        this.queue.splice(i, 1)
        this.pending.delete(item.key)
        item.reject(new RenderCancelled())
      }
    }
    if (this.inflight) {
      const n = pageFromKey(this.inflight.key)
      if (!keepPages.has(n)) this.inflight.task?.cancel()
    }
  }

  private async pump(): Promise<void> {
    if (this.inflight || this.destroyed) return
    const item = this.queue.shift()
    if (!item) return

    this.inflight = { key: item.key, task: null }
    let page: PDFPageProxy | null = null

    try {
      page = await this.doc.getPage(item.pageNumber)
      if (this.destroyed) throw new RenderCancelled()

      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const viewport = page.getViewport({ scale: item.scale })

      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width * dpr)
      canvas.height = Math.ceil(viewport.height * dpr)
      canvas.style.width = `${Math.floor(viewport.width)}px`
      canvas.style.height = `${Math.floor(viewport.height)}px`
      canvas.style.display = 'block'

      const ctx = canvas.getContext('2d', { alpha: false })
      if (!ctx) throw new Error('2d context unavailable')

      // PDF pages assume white stock; without this, any page that paints no
      // background composites onto black.
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)

      const task = page.render({
        canvasContext: ctx,
        viewport,
        transform: dpr === 1 ? undefined : [dpr, 0, 0, dpr, 0, 0],
      })
      this.inflight.task = task
      await task.promise

      const rendered: RenderedPage = {
        pageNumber: item.pageNumber,
        canvas,
        cssWidth: Math.floor(viewport.width),
        cssHeight: Math.floor(viewport.height),
        scale: item.scale,
      }
      this.store(item.key, rendered, canvas.width * canvas.height * 4)
      this.pending.delete(item.key)
      item.resolve(rendered)
    } catch (err) {
      this.pending.delete(item.key)
      item.reject(isCancellation(err) ? new RenderCancelled() : err)
    } finally {
      // Releases the page's own operator list; without it pdf.js holds every
      // page it has ever drawn.
      page?.cleanup()
      this.inflight = null
      if (this.queue.length > 0) void this.pump()
    }
  }

  private store(k: string, page: RenderedPage, bytes: number): void {
    this.cache.set(k, { ...page, bytes })
    this.cacheBytes += bytes
    this.evict()
  }

  private touch(k: string, entry: CacheEntry): void {
    // Map iterates in insertion order, so re-inserting makes this the newest.
    this.cache.delete(k)
    this.cache.set(k, entry)
  }

  private evict(): void {
    if (this.cacheBytes <= this.budget) return
    for (const [k, entry] of this.cache) {
      if (this.cacheBytes <= this.budget) break
      if (this.pinned.has(entry.pageNumber)) continue
      // Zeroing the canvas releases the backing store immediately rather than
      // waiting for GC to notice the detached element.
      entry.canvas.width = 0
      entry.canvas.height = 0
      this.cache.delete(k)
      this.cacheBytes -= entry.bytes
    }
  }

  /** Positioned text boxes for the selection layer, normalised to the unscaled page. */
  async getTextBoxes(pageNumber: number): Promise<TextItemBox[]> {
    const hit = this.textCache.get(pageNumber)
    if (hit) return hit
    const page = await this.doc.getPage(pageNumber)
    const boxes = await extractTextBoxes(page)
    this.textCache.set(pageNumber, boxes)
    page.cleanup()
    return boxes
  }

  /**
   * Whether a page carries real, selectable text.
   *
   * Scanned books are images of pages: pdf.js returns almost nothing from
   * `getTextContent`, so selection, copy and highlighting cannot work on them.
   * That is a property of the PDF, not a fault we can fix — but silently
   * offering a highlighter that does nothing is worse than saying so.
   */
  async hasSelectableText(pageNumber: number): Promise<boolean> {
    const boxes = await this.getTextBoxes(pageNumber)
    const characters = boxes.reduce((n, b) => n + b.text.trim().length, 0)
    // A scanned page still yields a header or a stamped page number; genuine
    // body text runs to hundreds of characters.
    return characters > 120
  }

  get stats(): PdfStats {
    return {
      cachedPages: this.cache.size,
      cacheBytes: this.cacheBytes,
      budget: this.budget,
      queued: this.queue.length,
      rendering: this.inflight !== null,
    }
  }

  async destroy(): Promise<void> {
    this.destroyed = true
    this.inflight?.task?.cancel()
    for (const item of this.queue) item.reject(new RenderCancelled())
    this.queue = []
    this.pending.clear()
    for (const entry of this.cache.values()) {
      entry.canvas.width = 0
      entry.canvas.height = 0
    }
    this.cache.clear()
    this.cacheBytes = 0
    this.textCache.clear()
    await this.doc.destroy()
  }
}

function key(pageNumber: number, scale: number): string {
  return `${pageNumber}@${scale.toFixed(3)}`
}

function pageFromKey(k: string): number {
  return Number(k.split('@')[0])
}

/** One positioned run of text, in unscaled PDF page units with a top-left origin. */
export interface TextItemBox {
  index: number
  text: string
  left: number
  top: number
  width: number
  height: number
  /** Radians; almost always 0, but rotated headings exist. */
  angle: number
}

async function extractTextBoxes(page: PDFPageProxy): Promise<TextItemBox[]> {
  const viewport = page.getViewport({ scale: 1 })
  const content = await page.getTextContent()
  const boxes: TextItemBox[] = []

  content.items.forEach((raw, index) => {
    const item = raw as { str?: string; transform?: number[]; width?: number; height?: number }
    if (!item.str || !item.transform || item.str.trim() === '') return

    // pdf.js gives a text matrix in PDF space (origin bottom-left). Compose it
    // with the viewport transform to land in the same top-left CSS space the
    // canvas is drawn in, so a span can be laid directly over its glyphs.
    const tx = pdfTransform(viewport.transform, item.transform)
    const height = Math.hypot(tx[2], tx[3])
    const angle = Math.atan2(tx[1], tx[0])

    boxes.push({
      index,
      text: item.str,
      left: tx[4],
      top: tx[5] - height,
      width: item.width ?? 0,
      height,
      angle,
    })
  })

  return boxes
}

/** 2D affine matrix multiply, in pdf.js's [a,b,c,d,e,f] convention. */
function pdfTransform(m1: number[], m2: number[]): number[] {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ]
}
