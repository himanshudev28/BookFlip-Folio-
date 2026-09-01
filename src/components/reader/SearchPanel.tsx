import { useEffect, useRef } from 'react'
import { ChevronDown, ChevronUp, Loader2, Search, X } from 'lucide-react'
import type { BookSearch } from '@/hooks/useBookSearch'
import type { SearchHit } from '@/lib/pdf/search'
import { cn } from '@/lib/cn'

/**
 * Search inside the open book.
 *
 * Deliberately not a library search: the results are places in *this* book, so
 * every row leads with its page number and carries enough of the sentence to
 * recognise. A bare list of page numbers would make the reader open six pages
 * to find the one they meant.
 *
 * Results arrive progressively while the scan runs, so the count climbs rather
 * than appearing at the end. That is worth the extra state: on a long book the
 * first useful result is usually available long before the last page is read,
 * and a spinner that hides them until then is slower for no reason.
 */
export function SearchPanel({
  search,
  onJump,
  onClose,
}: {
  search: BookSearch
  onJump: (hit: SearchHit) => void
  onClose: () => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [])

  // Keep the current result visible as the reader steps through with the
  // keyboard, which is the only way they can move past the bottom of the list.
  useEffect(() => {
    if (search.activeIndex < 0) return
    listRef.current
      ?.querySelector(`[data-hit="${search.activeIndex}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [search.activeIndex])

  const jump = (delta: 1 | -1) => {
    const hit = search.step(delta)
    if (hit) onJump(hit)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    switch (e.key) {
      case 'Enter':
        e.preventDefault()
        jump(e.shiftKey ? -1 : 1)
        break
      case 'ArrowDown':
        e.preventDefault()
        jump(1)
        break
      case 'ArrowUp':
        e.preventDefault()
        jump(-1)
        break
      case 'Escape':
        e.preventDefault()
        onClose()
        break
    }
  }

  const counter =
    search.hits.length > 0
      ? `${search.activeIndex >= 0 ? search.activeIndex + 1 : '–'} / ${search.hits.length}`
      : null

  return (
    <div
      role="dialog"
      aria-label="Search inside this book"
      onKeyDown={onKeyDown}
      className="absolute inset-x-3 top-14 z-40 overflow-hidden rounded-2xl border border-[var(--rule)] bg-[var(--surface-raised)] shadow-[var(--shadow-raised)] sm:left-auto sm:right-3 sm:w-[400px]"
    >
      <div className="flex items-center gap-2 border-b border-[var(--rule)] px-3 py-2">
        <Search size={15} strokeWidth={1.7} className="shrink-0 text-ink-faint" />

        <input
          ref={inputRef}
          value={search.query}
          onChange={(e) => search.setQuery(e.target.value)}
          placeholder="Search in this book"
          aria-label="Search in this book"
          className="min-w-0 flex-1 bg-transparent text-[0.8125rem] text-ink outline-none placeholder:text-ink-faint"
        />

        {search.scanning && <Loader2 size={13} className="shrink-0 animate-spin text-ink-faint" strokeWidth={1.8} />}

        {counter && (
          <span className="shrink-0 text-[0.6875rem] tabular-nums text-ink-faint">{counter}</span>
        )}

        <div className="flex shrink-0 items-center">
          <PanelButton label="Previous match" disabled={search.hits.length === 0} onClick={() => jump(-1)}>
            <ChevronUp size={15} strokeWidth={1.8} />
          </PanelButton>
          <PanelButton label="Next match" disabled={search.hits.length === 0} onClick={() => jump(1)}>
            <ChevronDown size={15} strokeWidth={1.8} />
          </PanelButton>
          <PanelButton label="Close search" onClick={onClose}>
            <X size={15} strokeWidth={1.8} />
          </PanelButton>
        </div>
      </div>

      {search.hits.length > 0 && (
        <ul ref={listRef} className="max-h-[46vh] overflow-y-auto overscroll-contain py-1">
          {search.hits.map((hit) => (
            <li key={hit.index}>
              <button
                type="button"
                data-hit={hit.index}
                onClick={() => {
                  search.select(hit.index)
                  onJump(hit)
                }}
                className={cn(
                  'flex w-full gap-2.5 px-3 py-2 text-left transition-colors duration-100',
                  hit.index === search.activeIndex
                    ? 'bg-[var(--accent-wash)]'
                    : 'hover:bg-[var(--surface-sunken)]',
                )}
              >
                <span className="mt-[0.1rem] shrink-0 text-[0.625rem] tabular-nums text-ink-faint">
                  {hit.pageNumber}
                </span>
                <span className="min-w-0 text-[0.75rem] leading-snug text-ink-secondary">
                  {hit.snippet.before}
                  <mark className="bg-transparent font-semibold text-ink">{hit.snippet.match}</mark>
                  {hit.snippet.after}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {search.empty && (
        <p className="px-3 py-4 text-center text-[0.75rem] text-ink-muted">
          No matches for “{search.query.trim()}”.
        </p>
      )}

      {search.scanning && search.progress && (
        <p className="border-t border-[var(--rule)] px-3 py-1.5 text-[0.625rem] tabular-nums text-ink-faint">
          Searching… page {search.progress.pagesScanned} of {search.progress.pageCount}
        </p>
      )}
    </div>
  )
}

function PanelButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="grid h-7 w-7 place-items-center rounded-md text-ink-muted transition-colors hover:text-ink disabled:opacity-35 disabled:hover:text-ink-muted"
    >
      {children}
    </button>
  )
}
