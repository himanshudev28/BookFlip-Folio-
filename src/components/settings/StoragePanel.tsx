import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { HardDrive } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useBooks } from '@/hooks/useBooks'
import { useStorage } from '@/hooks/useStorage'
import { formatBytes, requestPersistentStorage } from '@/lib/storage/estimate'
import { cn } from '@/lib/cn'
import type { BookSummary } from '@/types'

type Order = 'size' | 'added' | 'read'

const ORDERS: Array<{ id: Order; label: string }> = [
  { id: 'size', label: 'Size' },
  { id: 'added', label: 'Recently added' },
  { id: 'read', label: 'Recently read' },
]

/** What a book actually occupies: its PDF, plus the cover we rasterised. */
function bookBytes(book: BookSummary): number {
  return book.fileSize + (book.cover?.size ?? 0)
}

/**
 * Library storage (spec §20).
 *
 * The books are on the reader's own device, which makes this a real question
 * rather than a settings-page formality: at some point the phone will be full,
 * and the useful answer is not a percentage but *which book* is the four
 * hundred megabytes. So the panel is mostly a list, sorted by the three things
 * that would make someone remove one — how big it is, how long ago it arrived,
 * and whether they have touched it since.
 */
export function StoragePanel({ onClear }: { onClear: () => void }) {
  const storage = useStorage()
  const books = useBooks()
  const [order, setOrder] = useState<Order>('size')
  const [showAll, setShowAll] = useState(false)
  const [persistMsg, setPersistMsg] = useState('')

  const sorted = useMemo(() => {
    const list = [...(books ?? [])]
    if (order === 'size') return list.sort((a, b) => bookBytes(b) - bookBytes(a))
    if (order === 'added') return list.sort((a, b) => b.createdAt - a.createdAt)
    return list.sort((a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0))
  }, [books, order])

  const shown = showAll ? sorted : sorted.slice(0, 6)
  const libraryBytes = storage?.libraryBytes ?? 0
  const usage = storage?.usageBytes
  const quota = storage?.quotaBytes

  // Three bands, not one: the books, everything else this site keeps (covers'
  // caches, the app itself, the service worker's precache), and the room left.
  // A single "used" bar invites the reader to delete books to reclaim space
  // that books were not taking.
  const libraryPct = quota ? Math.min(100, (libraryBytes / quota) * 100) : 0
  const otherPct = quota && usage ? Math.max(0, Math.min(100 - libraryPct, ((usage - libraryBytes) / quota) * 100)) : 0

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-baseline gap-x-8 gap-y-3">
        <Figure value={storage ? String(storage.bookCount) : '—'} label={storage?.bookCount === 1 ? 'book' : 'books'} />
        <Figure value={storage ? formatBytes(libraryBytes) : '—'} label="in your library" />
        <Figure
          value={quota !== undefined && usage !== undefined ? formatBytes(quota - usage) : 'Unknown'}
          label="space left"
        />
      </div>

      {quota !== undefined && (
        <div className="mb-5">
          <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-sunken)]">
            <div
              className="h-full transition-[width] duration-700 ease-[var(--ease-paper)]"
              style={{
                width: `${Math.max(libraryPct > 0 ? 1 : 0, libraryPct)}%`,
                background: storage?.nearLimit ? '#a13b3b' : 'var(--accent)',
              }}
            />
            <div
              className="h-full bg-[var(--rule-strong)] transition-[width] duration-700 ease-[var(--ease-paper)]"
              style={{ width: `${otherPct}%` }}
            />
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.6875rem] text-ink-faint">
            <Key colour="var(--accent)" label={`Books ${formatBytes(libraryBytes)}`} />
            {usage !== undefined && usage > libraryBytes && (
              <Key colour="var(--rule-strong)" label={`App and caches ${formatBytes(usage - libraryBytes)}`} />
            )}
            <span className="tabular-nums">of {formatBytes(quota)} this browser allows</span>
          </div>
        </div>
      )}

      {storage?.nearLimit && (
        <p className="mb-5 rounded-lg border border-[#a13b3b]/30 bg-[#a13b3b]/[0.06] p-3 text-[0.75rem] leading-relaxed text-ink-secondary">
          You are close to this browser's storage limit. Remove a book you have finished before
          adding more, or the browser may start evicting data on its own.
        </p>
      )}

      {storage && !storage.persisted && (
        <div className="mb-5 flex items-start gap-3 rounded-lg bg-[var(--surface-sunken)] p-3">
          <HardDrive size={15} strokeWidth={1.6} className="mt-0.5 shrink-0 text-ink-muted" />
          <div className="flex-1">
            <p className="text-[0.75rem] leading-relaxed text-ink-secondary">
              Your library is not marked as persistent, so the browser could clear it if the device
              runs short of space.
            </p>
            <button
              onClick={async () => {
                const ok = await requestPersistentStorage()
                setPersistMsg(
                  ok
                    ? 'Your library is now marked persistent.'
                    : 'The browser declined. It usually grants this after the app is installed or used a few times.',
                )
              }}
              className="mt-1.5 text-[0.75rem] text-[var(--accent)] underline underline-offset-2"
            >
              Ask the browser to keep it
            </button>
            {persistMsg && <p className="mt-1.5 text-[0.6875rem] text-ink-faint">{persistMsg}</p>}
          </div>
        </div>
      )}

      {/* ---- The books themselves ---- */}
      {sorted.length > 0 && (
        <div className="mb-5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-[0.625rem] font-medium uppercase tracking-[0.11em] text-ink-muted">
              {order === 'size' ? 'Largest books' : order === 'added' ? 'Recently added' : 'Recently read'}
            </h3>
            <div
              role="radiogroup"
              aria-label="Sort books by"
              className="flex items-center gap-0.5 rounded-full border border-[var(--rule)] p-0.5"
            >
              {ORDERS.map(({ id, label }) => (
                <button
                  key={id}
                  role="radio"
                  aria-checked={order === id}
                  onClick={() => setOrder(id)}
                  className={cn(
                    'rounded-full px-2.5 py-1 text-[0.6875rem] transition-colors duration-150',
                    order === id
                      ? 'bg-[var(--surface-raised)] text-ink shadow-[var(--shadow-sm)]'
                      : 'text-ink-muted hover:text-ink-secondary',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <ul className="divide-y divide-[var(--rule)] border-y border-[var(--rule)]">
            {shown.map((book) => (
              <li key={book.id}>
                <Link
                  to={`/read/${book.id}`}
                  className="flex items-baseline justify-between gap-4 py-2.5 transition-opacity duration-150 hover:opacity-70"
                >
                  <div className="min-w-0">
                    <p className="truncate font-ui text-[0.8125rem] text-ink-secondary">{book.title}</p>
                    <p className="mt-0.5 text-[0.6875rem] tabular-nums text-ink-faint">
                      {book.pageCount} pages
                      {book.lastOpenedAt && order === 'read' && (
                        <>
                          <span className="mx-1.5">·</span>
                          read {new Date(book.lastOpenedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                        </>
                      )}
                      {order === 'added' && (
                        <>
                          <span className="mx-1.5">·</span>
                          added {new Date(book.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                        </>
                      )}
                      {order === 'read' && !book.lastOpenedAt && (
                        <>
                          <span className="mx-1.5">·</span>
                          never opened
                        </>
                      )}
                    </p>
                  </div>
                  <span className="shrink-0 text-[0.75rem] tabular-nums text-ink-muted">
                    {formatBytes(bookBytes(book))}
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          {sorted.length > shown.length && (
            <button
              onClick={() => setShowAll(true)}
              className="mt-3 text-[0.75rem] text-[var(--accent)] underline underline-offset-4 transition-opacity hover:opacity-75"
            >
              All {sorted.length} books
            </button>
          )}
        </div>
      )}

      <Button
        variant="ghost"
        size="sm"
        onClick={onClear}
        disabled={!storage || storage.bookCount === 0}
        className="-ml-3 text-[#a13b3b] hover:bg-[#a13b3b]/10 hover:text-[#8f2f2f]"
      >
        Clear local library
      </Button>
    </div>
  )
}

function Figure({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <p className="font-display text-[1.75rem] leading-none tracking-[-0.015em] text-ink">{value}</p>
      <p className="mt-1 text-[0.6875rem] text-ink-muted">{label}</p>
    </div>
  )
}

function Key({ colour, label }: { colour: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: colour }} />
      <span className="tabular-nums">{label}</span>
    </span>
  )
}
