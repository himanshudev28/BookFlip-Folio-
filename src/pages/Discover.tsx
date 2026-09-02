import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { Search, WifiOff, X } from 'lucide-react'
import { AppShell } from '@/components/ui/AppShell'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { DiscoveredCover } from '@/components/discovery/DiscoveredCover'
import { BookDetailSheet } from '@/components/discovery/BookDetailSheet'
import { useDiscovery } from '@/hooks/useDiscovery'
import { useSettings } from '@/hooks/useSettings'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { browseSubject, SUBJECT_SHELVES } from '@/lib/discovery/openLibrary'
import { SOURCES, sourceById } from '@/lib/discovery/sources'
import type { SourceId } from '@/lib/discovery/source'
import type { DiscoveredBook } from '@/lib/discovery/types'
import { settingsRepo } from '@/lib/db'
import { maybe, micro } from '@/lib/motion'
import { cn } from '@/lib/cn'

export function DiscoverPage() {
  const settings = useSettings()
  const { query, setQuery, books, total, loading, error, offline, retry } = useDiscovery(
    settings.discoverySources,
  )
  const reduced = useReducedMotion()
  const inputRef = useRef<HTMLInputElement>(null)
  const [selected, setSelected] = useState<DiscoveredBook | null>(null)
  const [shelf, setShelf] = useState<string | null>(null)
  const [shelfBooks, setShelfBooks] = useState<DiscoveredBook[]>([])
  const [shelfLoading, setShelfLoading] = useState(false)

  // "/" focuses search (spec §24, §26).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, [contenteditable]')) return
      if (e.key === '/') {
        e.preventDefault()
        inputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Subject shelves are loaded on demand rather than all nine at once — nine
  // parallel requests on page load is rude to an open, donation-funded API.
  useEffect(() => {
    if (!shelf) return
    let cancelled = false
    const ac = new AbortController()
    setShelfLoading(true)
    void browseSubject(shelf, { signal: ac.signal })
      .then((r) => !cancelled && setShelfBooks(r.books))
      .catch(() => !cancelled && setShelfBooks([]))
      .finally(() => !cancelled && setShelfLoading(false))
    return () => {
      cancelled = true
      ac.abort()
    }
  }, [shelf])

  const searching = query.trim().length > 0
  const results = searching ? books : shelfBooks
  const busy = searching ? loading : shelfLoading

  return (
    <AppShell>
      <div className="mx-auto max-w-[1180px] px-6 pb-28 pt-6 md:px-10 md:pb-16 md:pt-14">
        <header className="mb-9">
          <h1 className="text-display leading-none">Find something worth reading.</h1>
          <p className="mt-2 max-w-[46ch] text-[0.875rem] leading-relaxed text-ink-muted">
            Millions of records from Open Library. Public-domain books can come home with you.
          </p>
        </header>

        <div className="relative mb-3 max-w-[560px]">
          <Search
            size={17}
            strokeWidth={1.7}
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-faint"
          />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search books, authors, subjects…"
            aria-label="Search books, authors, subjects"
            className="h-12 w-full rounded-full border border-[var(--rule)] bg-[var(--surface)] pl-11 pr-11 text-[0.9375rem] text-ink placeholder:text-ink-faint transition-colors duration-200 focus:border-[var(--rule-strong)] focus:outline-none"
          />
          {query ? (
            <button
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-4 top-1/2 -translate-y-1/2 text-ink-faint hover:text-ink"
            >
              <X size={16} strokeWidth={1.8} />
            </button>
          ) : (
            <kbd className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 rounded border border-[var(--rule)] px-1.5 py-0.5 font-mono text-[0.6875rem] text-ink-faint">
              /
            </kbd>
          )}
        </div>

        {!searching && settings.recentSearches.length > 0 && (
          <div className="mb-8 flex flex-wrap items-center gap-2">
            <span className="text-[0.6875rem] uppercase tracking-[0.1em] text-ink-faint">Recent</span>
            {settings.recentSearches.map((s) => (
              <button
                key={s}
                onClick={() => setQuery(s)}
                className="rounded-full border border-[var(--rule)] px-3 py-1 text-[0.75rem] text-ink-muted transition-colors hover:border-[var(--rule-strong)] hover:text-ink"
              >
                {s}
              </button>
            ))}
            <button
              onClick={() => void settingsRepo.clearRecentSearches()}
              className="text-[0.6875rem] text-ink-faint underline underline-offset-2 hover:text-ink-muted"
            >
              clear
            </button>
          </div>
        )}

        {/* Which catalogues to ask. Shown while searching as well, because
            "no results" and "you have Google Books turned off" look identical
            otherwise, and only one of them is the reader's to fix. */}
        <div className="mb-7 flex flex-wrap items-center gap-2">
          <span className="text-[0.625rem] uppercase tracking-[0.1em] text-ink-faint">Sources</span>
          {SOURCES.map((source) => {
            const on = settings.discoverySources.includes(source.id)
            return (
              <button
                key={source.id}
                onClick={() => void settingsRepo.update({ discoverySources: toggleSource(settings.discoverySources, source.id) })}
                aria-pressed={on}
                title={source.blurb}
                className={cn(
                  'rounded-full border px-3 py-1 text-[0.75rem] transition-colors duration-150',
                  on
                    ? 'border-[var(--accent)] bg-[var(--accent-wash)] text-ink'
                    : 'border-[var(--rule)] text-ink-faint hover:border-[var(--rule-strong)] hover:text-ink-muted',
                )}
              >
                {source.name}
              </button>
            )
          })}
        </div>

        {settings.discoverySources.length === 0 && (
          <p className="mb-7 text-[0.75rem] text-ink-muted">
            Every source is switched off, so there is nothing to search.
          </p>
        )}

        {!searching && (
          <div className="mb-9 flex flex-wrap gap-2">
            {SUBJECT_SHELVES.map((s) => (
              <button
                key={s.key}
                onClick={() => setShelf(shelf === s.key ? null : s.key)}
                aria-pressed={shelf === s.key}
                className={cn(
                  'rounded-full border px-3.5 py-1.5 text-[0.8125rem] transition-colors duration-150',
                  shelf === s.key
                    ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ground)]'
                    : 'border-[var(--rule)] text-ink-secondary hover:border-[var(--rule-strong)] hover:text-ink',
                )}
              >
                {s.label}
              </button>
            ))}
          </div>
        )}

        {error && (
          <div className="mb-8 flex items-start gap-3 rounded-xl border border-[var(--rule)] bg-[var(--surface)] p-4">
            {offline && <WifiOff size={17} strokeWidth={1.6} className="mt-0.5 shrink-0 text-ink-muted" />}
            <div className="flex-1">
              <p className="text-[0.875rem] text-ink">
                {offline ? 'You’re offline.' : 'Search is unavailable.'}
              </p>
              <p className="mt-0.5 text-[0.75rem] text-ink-muted">
                {offline
                  ? 'Discovery needs a connection — but your own library still works.'
                  : error}
              </p>
            </div>
            <Button size="sm" variant="secondary" onClick={retry}>
              Try again
            </Button>
          </div>
        )}

        {busy && <ResultsSkeleton />}

        {!busy && searching && results.length > 0 && (
          <p className="mb-5 text-[0.6875rem] uppercase tracking-[0.11em] text-ink-muted">
            {total.toLocaleString()} {total === 1 ? 'result' : 'results'} · showing {results.length}
          </p>
        )}

        {!busy && !error && results.length > 0 && (
          <div className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 md:gap-x-7 lg:grid-cols-5 xl:grid-cols-6">
            {results.map((book, i) => (
              <motion.button
                key={book.id}
                initial={reduced ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={maybe({ ...micro, delay: Math.min(i * 0.022, 0.4) }, reduced)}
                onClick={() => setSelected(book)}
                className="group text-left"
              >
                <div className="transition-transform duration-200 ease-[var(--ease-paper)] group-hover:-translate-y-1.5">
                  <DiscoveredCover
                    title={book.title}
                    authors={book.authors}
                    coverUrl={book.coverUrl}
                    className="shadow-[var(--shadow-book)] group-hover:shadow-[var(--shadow-book-lifted)]"
                  />
                </div>
                <h3 className="mt-2.5 line-clamp-2 text-[0.75rem] font-medium leading-snug text-ink">
                  {book.title}
                </h3>
                <p className="mt-0.5 truncate text-[0.6875rem] text-ink-muted">
                  {book.authors[0] ?? 'Unknown'}
                  {book.firstPublishYear ? ` · ${book.firstPublishYear}` : ''}
                </p>
                {book.access === 'public' ? (
                  <p className="mt-1 text-[0.625rem] uppercase tracking-[0.08em] text-[var(--accent)]">
                    Free to keep
                  </p>
                ) : (
                  // Which catalogue found it. Only worth saying when there is
                  // nothing to import, because then where it came from is the
                  // only thing that explains what can be done with it.
                  <p className="mt-1 truncate text-[0.625rem] text-ink-faint">
                    {sourceById(book.source)?.name}
                  </p>
                )}
              </motion.button>
            ))}
          </div>
        )}

        {!busy && !error && searching && results.length === 0 && (
          <EmptyState
            headline="Nothing under that name."
            body={`No catalogue has a match for “${query}”. Try an author, or a subject like “astronomy”.`}
          />
        )}

        {!busy && !error && !searching && !shelf && (
          <EmptyState
            headline="What are you in the mood for?"
            body="Search above, or pick a subject to browse. Press / to jump to the search field."
          />
        )}
      </div>

      <BookDetailSheet book={selected} onClose={() => setSelected(null)} />
    </AppShell>
  )
}

/** Book-shaped skeletons, staggered like covers being set out (spec §30). */
function ResultsSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 md:gap-x-7 lg:grid-cols-5 xl:grid-cols-6">
      {Array.from({ length: 12 }).map((_, i) => (
        <div key={i} className="animate-pulse" style={{ animationDelay: `${i * 55}ms` }}>
          <div className="aspect-[2/3] rounded-[2px_3px_3px_2px] bg-[var(--surface-sunken)]" />
          <div className="mt-2.5 h-2.5 w-4/5 rounded bg-[var(--surface-sunken)]" />
          <div className="mt-1.5 h-2.5 w-1/2 rounded bg-[var(--surface-sunken)]" />
        </div>
      ))}
    </div>
  )
}

/**
 * Turning a catalogue on or off.
 *
 * Turning the last one off is allowed. Silently refusing a click is a worse
 * answer than letting the reader do it and saying plainly what has happened —
 * which the line above the results does.
 */
function toggleSource(current: SourceId[], id: SourceId): SourceId[] {
  return current.includes(id) ? current.filter((s) => s !== id) : [...current, id]
}
