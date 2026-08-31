import { useEffect, useRef, useState } from 'react'
import { PdfDocument, RenderCancelled, type PdfStats } from '@/lib/pdf/PdfDocument'
import { buildTextLayer, TEXT_LAYER_CLASS } from '@/lib/pdf/textLayer'
import { booksRepo } from '@/lib/db'
import { useBooks } from '@/hooks/useBooks'
import { formatBytes } from '@/lib/storage/estimate'
import { Button } from '@/components/ui/Button'

/**
 * Dev-only harness for the PDF engine (dev builds route it at /_pdf).
 *
 * The reader is a large surface to debug through. This exercises the engine
 * directly — cache hits, eviction under budget, queue cancellation, text layer
 * alignment — so that when a page fails to appear in Phase 4 it is obvious
 * whether the fault is in the engine or the animation on top of it.
 */
export function PdfHarnessPage() {
  const books = useBooks()
  const [docId, setDocId] = useState<string | null>(null)
  const [doc, setDoc] = useState<PdfDocument | null>(null)
  const [page, setPage] = useState(1)
  const [scale, setScale] = useState(1)
  const [log, setLog] = useState<string[]>([])
  const [stats, setStats] = useState<PdfStats | null>(null)
  const host = useRef<HTMLDivElement>(null)
  const textHost = useRef<HTMLDivElement>(null)

  const say = (m: string) => setLog((l) => [`${new Date().toLocaleTimeString()} ${m}`, ...l].slice(0, 22))

  useEffect(() => {
    if (!docId) return
    let cancelled = false
    let opened: PdfDocument | null = null
    const t0 = performance.now()

    void (async () => {
      const book = await booksRepo.get(docId)
      if (!book || cancelled) return
      opened = await PdfDocument.open(book.fileBlob)
      if (cancelled) {
        void opened.destroy()
        return
      }
      setDoc(opened)
      say(`opened ${book.title} — ${opened.numPages}pp in ${(performance.now() - t0).toFixed(0)}ms`)
    })()

    return () => {
      cancelled = true
      void opened?.destroy()
      setDoc(null)
    }
  }, [docId])

  // Render the current page and prefetch its neighbours, exactly as the reader
  // will: pin the window, cancel everything outside it, then request.
  useEffect(() => {
    if (!doc || !host.current) return
    let stale = false
    const window_ = [page - 1, page, page + 1].filter((n) => n >= 1 && n <= doc.numPages)
    doc.pin(window_)
    doc.cancelExcept(new Set(window_))

    const t0 = performance.now()
    const wasCached = doc.peek(page, scale) !== null

    void doc
      .requestPage(page, scale, 10)
      .then(async (rendered) => {
        if (stale || !host.current) return
        host.current.replaceChildren(rendered.canvas)
        say(`page ${page} ${wasCached ? 'CACHE' : 'render'} ${(performance.now() - t0).toFixed(0)}ms`)

        if (textHost.current) {
          const boxes = await doc.getTextBoxes(page)
          if (stale || !textHost.current) return
          textHost.current.style.width = `${rendered.cssWidth}px`
          textHost.current.style.height = `${rendered.cssHeight}px`
          buildTextLayer(textHost.current, boxes, scale)
        }
        doc.prefetch([page + 1, page + 2, page - 1], scale)
        setStats(doc.stats)
      })
      .catch((e) => {
        if (!(e instanceof RenderCancelled)) say(`page ${page} ERROR ${String(e)}`)
      })

    return () => {
      stale = true
    }
  }, [doc, page, scale])

  async function stressFlick() {
    if (!doc) return
    const t0 = performance.now()
    say('stress: 20 rapid turns…')
    for (let i = 0; i < 20; i++) {
      setPage((p) => Math.min(doc.numPages, p + 1))
      await new Promise((r) => setTimeout(r, 40))
    }
    say(`stress done in ${(performance.now() - t0).toFixed(0)}ms`)
    setTimeout(() => setStats(doc.stats), 600)
  }

  async function fillCache() {
    if (!doc) return
    say('filling cache to force eviction…')
    const t0 = performance.now()
    for (let n = 1; n <= Math.min(80, doc.numPages); n++) {
      try {
        await doc.requestPage(n, scale, 0)
      } catch {
        /* cancelled */
      }
    }
    say(`filled 80 pages in ${((performance.now() - t0) / 1000).toFixed(1)}s`)
    setStats(doc.stats)
  }

  return (
    <div className="min-h-dvh bg-[var(--ground)] p-6">
      <h1 className="mb-4 font-display text-[1.5rem]">PDF engine harness</h1>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select
          value={docId ?? ''}
          onChange={(e) => setDocId(e.target.value || null)}
          className="h-9 rounded-lg border border-[var(--rule)] bg-[var(--surface)] px-2 text-[0.8125rem]"
        >
          <option value="">select a book…</option>
          {books?.map((b) => (
            <option key={b.id} value={b.id}>
              {b.title} ({b.pageCount}pp)
            </option>
          ))}
        </select>
        <Button size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))}>prev</Button>
        <Button size="sm" onClick={() => doc && setPage((p) => Math.min(doc.numPages, p + 1))}>next</Button>
        <Button size="sm" onClick={() => setPage((p) => Math.min(doc?.numPages ?? 1, p + 25))}>+25</Button>
        <Button size="sm" onClick={() => setScale((s) => Math.max(0.4, s - 0.25))}>zoom −</Button>
        <Button size="sm" onClick={() => setScale((s) => Math.min(3, s + 0.25))}>zoom +</Button>
        <Button size="sm" variant="primary" onClick={stressFlick}>stress 20 turns</Button>
        <Button size="sm" variant="primary" onClick={fillCache}>fill cache (80pp)</Button>
        <span className="text-[0.75rem] tabular-nums text-ink-muted">
          page {page}/{doc?.numPages ?? '—'} @ {scale.toFixed(2)}x
        </span>
      </div>

      {stats && (
        <div className="mb-4 flex gap-5 text-[0.75rem] tabular-nums text-ink-secondary">
          <span>cached: {stats.cachedPages} pages</span>
          <span>
            bitmap: {formatBytes(stats.cacheBytes)} / {formatBytes(stats.budget)}
          </span>
          <span>queued: {stats.queued}</span>
          <span>{stats.rendering ? 'rendering' : 'idle'}</span>
        </div>
      )}

      <div className="flex gap-6">
        <div className="relative inline-block shadow-[var(--shadow-raised)]" style={{ lineHeight: 0 }}>
          <div ref={host} />
          <div ref={textHost} className={TEXT_LAYER_CLASS} data-harness-text />
        </div>

        <pre className="max-h-[70vh] min-w-[320px] overflow-auto rounded-lg bg-[var(--surface-sunken)] p-3 text-[0.6875rem] leading-relaxed text-ink-secondary">
          {log.join('\n')}
        </pre>
      </div>
    </div>
  )
}
