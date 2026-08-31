import { useEffect, useState } from 'react'
import { ExternalLink, Check, Download, Library } from 'lucide-react'
import { Sheet } from '@/components/ui/Sheet'
import { Button } from '@/components/ui/Button'
import { DiscoveredCover } from './DiscoveredCover'
import { fetchDescription, looksImportable, resolvePublicPdf } from '@/lib/discovery/openLibrary'
import type { DiscoveredBook } from '@/lib/discovery/types'
import { booksRepo } from '@/lib/db'
import { ingestPdf } from '@/lib/pdf/ingest'

type ImportState = 'idle' | 'downloading' | 'reading' | 'done' | 'error'

/**
 * Detail view for a discovered book (spec §23).
 *
 * The action offered depends strictly on the rights the source reports:
 * public-domain scans can be brought into the library, lending-only works link
 * out to where they can legally be borrowed, and everything else offers only
 * the catalogue record. Nothing here bypasses a paywall, DRM or a login.
 */
export function BookDetailSheet({ book, onClose }: { book: DiscoveredBook | null; onClose: () => void }) {
  const [description, setDescription] = useState('')
  const [state, setState] = useState<ImportState>('idle')
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!book) return
    setState('idle')
    setMessage('')
    setDescription(book.description)

    const ac = new AbortController()
    void fetchDescription(book.id, ac.signal).then((d) => {
      if (d && !ac.signal.aborted) setDescription(d)
    })
    return () => ac.abort()
  }, [book])

  const importable = book ? looksImportable(book) : false

  async function importBook() {
    if (!book) return
    setState('downloading')
    setMessage('')
    try {
      const resolved = await resolvePublicPdf(book)
      if (!resolved) throw new Error('The archive has no downloadable PDF for this edition.')

      const response = await fetch(resolved.url)
      if (!response.ok) throw new Error(`The archive returned ${response.status}.`)
      const blob = await response.blob()

      setState('reading')
      const fileName = `${book.title.replace(/[^\w\s-]/g, '').trim() || 'book'}.pdf`
      const file = new File([blob], fileName, { type: 'application/pdf' })
      const ingested = await ingestPdf(file)

      await booksRepo.add({
        ...ingested,
        // The catalogue metadata is better than anything in the scan itself.
        title: book.title,
        author: book.authors.join(', '),
        description,
        tags: book.subjects.slice(0, 4),
      })
      setState('done')
    } catch (err) {
      setState('error')
      // Cross-origin refusals are the common failure; say what to do instead.
      setMessage(
        err instanceof TypeError
          ? 'The archive would not allow a direct download from the browser. Open the source and download it, then add the file to your library.'
          : err instanceof Error
            ? err.message
            : 'That download failed.',
      )
    }
  }

  return (
    <Sheet open={book !== null} onClose={onClose} title={book?.title ?? ''} subtitle={book?.authors.join(', ')}>
      {book && (
        <div className="space-y-6">
          <div className="flex gap-5">
            <DiscoveredCover
              title={book.title}
              authors={book.authors}
              coverUrl={book.coverUrl}
              className="w-[124px] shrink-0 shadow-[var(--shadow-book)]"
            />
            <dl className="min-w-0 flex-1 space-y-2.5 text-[0.8125rem]">
              {book.firstPublishYear && (
                <Row label="First published">{book.firstPublishYear}</Row>
              )}
              {book.languages.length > 0 && (
                <Row label="Language">{book.languages.slice(0, 3).join(', ').toUpperCase()}</Row>
              )}
              <Row label="Availability">
                {book.access === 'public'
                  ? 'Public domain'
                  : book.access === 'borrowable'
                    ? 'Borrow from the source'
                    : 'Catalogue record only'}
              </Row>
            </dl>
          </div>

          {description && (
            <p className="font-reader text-[0.875rem] leading-[1.75] text-ink-secondary">
              {description.length > 900 ? `${description.slice(0, 900)}…` : description}
            </p>
          )}

          {book.subjects.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {book.subjects.map((s) => (
                <span
                  key={s}
                  className="rounded-full border border-[var(--rule)] px-2.5 py-1 text-[0.6875rem] text-ink-muted"
                >
                  {s}
                </span>
              ))}
            </div>
          )}

          <div className="space-y-2 border-t border-[var(--rule)] pt-5">
            {importable && state !== 'done' && (
              <Button
                variant="primary"
                className="w-full"
                onClick={importBook}
                disabled={state === 'downloading' || state === 'reading'}
              >
                {state === 'downloading' && <><Spinner /> Downloading…</>}
                {state === 'reading' && <><Spinner /> Reading pages…</>}
                {(state === 'idle' || state === 'error') && (
                  <>
                    <Download size={15} strokeWidth={1.8} />
                    Add to library
                  </>
                )}
              </Button>
            )}

            {state === 'done' && (
              <div className="flex items-center justify-center gap-2 rounded-full bg-[var(--accent-wash)] py-2.5 text-[0.8125rem] text-ink">
                <Check size={15} strokeWidth={2} />
                On your shelf
              </div>
            )}

            {message && (
              <p className="rounded-lg bg-[var(--surface-sunken)] p-3 text-[0.75rem] leading-relaxed text-ink-secondary">
                {message}
              </p>
            )}

            {book.access === 'borrowable' && (
              <p className="text-[0.75rem] leading-relaxed text-ink-muted">
                This book is available to borrow rather than to keep. Open the source to read it there.
              </p>
            )}

            <a href={book.sourceUrl} target="_blank" rel="noreferrer noopener" className="block">
              <Button variant="secondary" className="w-full">
                <ExternalLink size={14} strokeWidth={1.8} />
                Open source
              </Button>
            </a>

            {!importable && book.access !== 'borrowable' && (
              <p className="flex items-start gap-2 pt-1 text-[0.75rem] leading-relaxed text-ink-faint">
                <Library size={13} strokeWidth={1.6} className="mt-0.5 shrink-0" />
                No freely available full text. Folio only imports books whose rights allow it.
              </p>
            )}
          </div>
        </div>
      )}
    </Sheet>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[0.625rem] uppercase tracking-[0.1em] text-ink-faint">{label}</dt>
      <dd className="text-ink">{children}</dd>
    </div>
  )
}

function Spinner() {
  return <span className="h-3.5 w-3.5 animate-spin rounded-full border-[1.5px] border-current/30 border-t-current" />
}
