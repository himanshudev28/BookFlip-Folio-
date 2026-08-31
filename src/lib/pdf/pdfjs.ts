import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'

export type { PDFDocumentProxy, PDFPageProxy }

/**
 * pdf.js, loaded on demand.
 *
 * The engine is roughly 700KB of JavaScript. Opening the shelf does not need
 * it — only adding a book or opening one does — so it is behind a dynamic
 * import and the library screen no longer pays for the reader. The module is
 * cached after the first call, so the second book opens instantly.
 *
 * The worker URL is resolved by Vite at build time and emitted as its own
 * asset; Phase 8's service worker must precache it or offline reading breaks.
 */
let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null

export function loadPdfjs(): Promise<typeof import('pdfjs-dist')> {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const [lib, worker] = await Promise.all([
        import('pdfjs-dist'),
        import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
      ])
      lib.GlobalWorkerOptions.workerSrc = worker.default
      return lib
    })()
  }
  return pdfjsPromise
}

/**
 * Opens a PDF from a Blob.
 *
 * Note the `slice(0)`: pdf.js transfers the ArrayBuffer to its worker, which
 * detaches it. Handing it the same buffer twice — which is exactly what
 * happens when a book is opened, closed and reopened — throws on the second
 * call, and the copy is what prevents it.
 */
export async function openPdf(blob: Blob): Promise<PDFDocumentProxy> {
  const pdfjs = await loadPdfjs()
  const buffer = await blob.arrayBuffer()
  return pdfjs.getDocument({
    data: new Uint8Array(buffer.slice(0)),
    // Folio ships no CMap or standard-font assets; disabling these keeps the
    // offline bundle honest rather than silently depending on a CDN.
    isEvalSupported: false,
    useSystemFonts: true,
  }).promise
}
