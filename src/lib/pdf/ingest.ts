import { openPdf, type PDFDocumentProxy } from './pdfjs'
import type { NewBookInput } from '@/lib/db'

export interface IngestResult extends NewBookInput {}

const COVER_MAX_WIDTH = 480

/**
 * Turns a raw PDF file into a library record (spec §6).
 *
 * Title resolution goes: embedded metadata → first-page heuristic is
 * deliberately NOT attempted (it produces garbage more often than not) →
 * a cleaned-up filename. A wrong title the user has to fix is worse than an
 * obvious one they can accept, so we prefer the honest filename fallback.
 */
export async function ingestPdf(file: File, signal?: AbortSignal): Promise<IngestResult> {
  const doc = await openPdf(file)
  try {
    signal?.throwIfAborted()

    const { title, author } = await readMetadata(doc, file.name)
    const cover = await renderCover(doc)

    return {
      title,
      author,
      fileBlob: file,
      fileName: file.name,
      pageCount: doc.numPages,
      cover,
    }
  } finally {
    // Always tear the worker document down — leaving it open holds the whole
    // parsed PDF in the worker for the life of the tab.
    await doc.destroy()
  }
}

async function readMetadata(
  doc: PDFDocumentProxy,
  fileName: string,
): Promise<{ title: string; author: string }> {
  let title = ''
  let author = ''

  try {
    const meta = await doc.getMetadata()
    const info = meta.info as { Title?: string; Author?: string } | undefined
    title = (info?.Title ?? '').trim()
    author = (info?.Author ?? '').trim()
  } catch {
    /* Malformed metadata dictionaries are common; fall through to filename. */
  }

  // Producers frequently stuff the source path or a LaTeX job name into Title.
  if (!title || looksLikeJunkTitle(title)) title = titleFromFileName(fileName)

  return { title, author }
}

function looksLikeJunkTitle(title: string): boolean {
  return (
    title.length < 2 ||
    /\.(pdf|docx?|tex|indd|ps)$/i.test(title) ||
    /^(untitled|microsoft word|document\d*|print job|pdf document)/i.test(title) ||
    /[/\\]/.test(title)
  )
}

/** "the-pragmatic_programmer (2nd ed).pdf" → "The Pragmatic Programmer (2nd Ed)" */
export function titleFromFileName(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, '')
  const spaced = base.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!spaced) return 'Untitled'
  return spaced.replace(/\b\p{Ll}/gu, (c) => c.toUpperCase())
}

/**
 * Rasterises page 1 as the cover.
 *
 * JPEG rather than PNG: a cover is a photograph-like page scan, and at quality
 * 0.82 it is roughly a tenth the size — meaningful when the shelf holds 50 of
 * them and the browser quota is finite.
 */
async function renderCover(doc: PDFDocumentProxy): Promise<Blob | null> {
  try {
    const page = await doc.getPage(1)
    const base = page.getViewport({ scale: 1 })
    const scale = Math.min(COVER_MAX_WIDTH / base.width, 2)
    const viewport = page.getViewport({ scale })

    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    const context = canvas.getContext('2d', { alpha: false })
    if (!context) return null

    // Pages with no background paint would otherwise composite onto black.
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)

    await page.render({ canvasContext: context, viewport }).promise
    page.cleanup()

    return await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.82)
    })
  } catch {
    // A cover is a nicety; a book with a generated cover is still a book.
    return null
  }
}
