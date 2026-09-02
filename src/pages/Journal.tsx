import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, NotebookPen } from 'lucide-react'
import { AppShell } from '@/components/ui/AppShell'
import { EmptyState } from '@/components/ui/EmptyState'
import { booksRepo, readingRepo } from '@/lib/db'
import {
  byBook,
  formatDay,
  formatDuration,
  formatPageRange,
  inMonth,
  localMonth,
  monthGrid,
  relativeDay,
  streak,
  timeline,
  totals,
  type TimelineDay,
} from '@/lib/reading/stats'
import type { BookSummary } from '@/types'
import { cn } from '@/lib/cn'

/**
 * The reading journal.
 *
 * A record, not a scoreboard. There are no badges, no targets and nothing to
 * fail at: the page shows what was read and when, and stops. The one figure
 * that comes close to a game — the streak — is shown only once there is a run
 * worth mentioning, because "0 day streak" is a reproach, and nobody needs
 * their reading app to be disappointed in them.
 */
export function JournalPage() {
  const days = useLiveQuery(() => readingRepo.all(), [], [])
  // Summaries, never whole records: a Book carries its PDF bytes, and this page
  // reads a title and a page count off every book in the library. Loading the
  // full records would pin the entire library in memory to render a list of
  // names (see booksRepo.toSummary).
  const books = useLiveQuery(() => booksRepo.listSummaries(), [], [])
  const [month, setMonth] = useState(() => localMonth())
  // A fortnight is about as far back as anyone scrolls without meaning to; the
  // rest is one tap away rather than several hundred rows nobody asked for.
  const [daysShown, setDaysShown] = useState(14)

  const titles = useMemo(() => new Map(books.map((b) => [b.id, b])), [books])

  const all = useMemo(() => totals(days), [days])
  const thisMonth = useMemo(() => totals(inMonth(days, month)), [days, month])
  const weeks = useMemo(() => monthGrid(month, days), [days, month])
  const perBook = useMemo(() => byBook(days), [days])
  const run = useMemo(() => streak(days), [days])
  const history = useMemo(() => timeline(days), [days])

  const hasAnything = all.seconds > 0 || all.pages > 0

  return (
    <AppShell>
      <div className="mx-auto max-w-[820px] px-6 pb-28 pt-6 md:px-10 md:pb-16 md:pt-14">
        <header className="mb-10">
          <h1 className="text-display leading-none">Your Reading</h1>
          <p className="mt-2 text-[0.875rem] text-ink-muted">
            Kept on this device, like everything else here.
          </p>
        </header>

        {!hasAnything ? (
          <EmptyState
            ornament={<NotebookPen size={26} strokeWidth={1.2} className="text-ink-faint" />}
            headline="The journal is empty."
            body="Open a book and read for a while. Time is counted only while you are actually on the page — a tab left open overnight is not reading."
          />
        ) : (
          <>
            <section className="mb-10 grid grid-cols-3 gap-px overflow-hidden rounded-xl bg-[var(--rule)]">
              <Figure value={String(all.books)} label={all.books === 1 ? 'book' : 'books'} />
              <Figure value={all.pages.toLocaleString()} label="pages" />
              <Figure value={formatDuration(all.seconds)} label="reading" />
            </section>

            {run > 1 && (
              <p className="mb-10 -mt-6 text-[0.75rem] text-ink-faint">
                {run} days in a row.
              </p>
            )}

            {/* The history itself. First, because "what did I read yesterday" is
                the question people come here with; the calendar below answers
                the different one about the shape of a month. */}
            <section className="mb-12">
              <h2 className="mb-4 text-[0.625rem] font-medium uppercase tracking-[0.11em] text-ink-muted">
                Timeline
              </h2>

              <div className="space-y-7">
                {history.slice(0, daysShown).map((entry) => (
                  <TimelineSection key={entry.date} day={entry} books={titles} />
                ))}
              </div>

              {history.length > daysShown && (
                <button
                  onClick={() => setDaysShown((n) => n + 30)}
                  className="mt-7 text-[0.75rem] text-[var(--accent)] underline underline-offset-4 transition-opacity hover:opacity-75"
                >
                  Earlier reading
                </button>
              )}
            </section>

            <section className="mb-10">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[0.625rem] font-medium uppercase tracking-[0.11em] text-ink-muted">
                  {monthName(month)}
                </h2>
                <div className="flex items-center gap-1">
                  <MonthButton label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>
                    <ChevronLeft size={15} strokeWidth={1.8} />
                  </MonthButton>
                  <MonthButton
                    label="Next month"
                    disabled={month >= localMonth()}
                    onClick={() => setMonth(shiftMonth(month, 1))}
                  >
                    <ChevronRight size={15} strokeWidth={1.8} />
                  </MonthButton>
                </div>
              </div>

              <Calendar weeks={weeks} />

              <dl className="mt-4 grid grid-cols-3 gap-4 text-[0.75rem]">
                <Row label="Books" value={String(thisMonth.books)} />
                <Row label="Pages" value={thisMonth.pages.toLocaleString()} />
                <Row label="Time" value={formatDuration(thisMonth.seconds)} />
              </dl>
            </section>

            <section>
              <h2 className="mb-3 text-[0.625rem] font-medium uppercase tracking-[0.11em] text-ink-muted">
                By book
              </h2>
              <ul className="divide-y divide-[var(--rule)] border-y border-[var(--rule)]">
                {perBook.map((entry) => {
                  const bookRecord = titles.get(entry.bookId)
                  return (
                    <li key={entry.bookId}>
                      <BookRow
                        title={bookRecord?.title ?? 'A book you have since removed'}
                        author={bookRecord?.author ?? ''}
                        href={bookRecord ? `/read/${entry.bookId}` : null}
                        started={entry.started}
                        lastRead={entry.lastRead}
                        seconds={entry.seconds}
                        currentPage={bookRecord?.currentPage ?? 0}
                        pageCount={bookRecord?.pageCount ?? 0}
                      />
                    </li>
                  )
                })}
              </ul>
            </section>
          </>
        )}
      </div>
    </AppShell>
  )
}

/**
 * One day of the timeline.
 *
 * The date is set as a running head with a rule under it, and the day's total
 * sits at the other end of that rule — so a day can be weighed at a glance
 * without reading any of the books on it.
 */
function TimelineSection({ day, books }: { day: TimelineDay; books: Map<string, BookSummary> }) {
  return (
    <div>
      <div className="mb-2.5 flex items-baseline justify-between gap-4 border-b border-[var(--rule)] pb-1.5">
        <h3 className="font-ui text-[0.75rem] font-medium text-ink">{relativeDay(day.date)}</h3>
        <span className="shrink-0 text-[0.6875rem] tabular-nums text-ink-faint">
          {formatDuration(day.seconds)}
        </span>
      </div>

      <ul className="space-y-2">
        {day.entries.map((entry) => {
          const book = books.get(entry.bookId)
          const range = formatPageRange(entry.firstPage, entry.lastPage)
          const body = (
            <div className="flex items-baseline justify-between gap-4 py-0.5">
              <div className="min-w-0">
                <p className="truncate font-ui text-[0.8125rem] text-ink-secondary">
                  {book?.title ?? 'A book you have since removed'}
                </p>
                <p className="mt-0.5 text-[0.6875rem] tabular-nums text-ink-faint">
                  {/* Days recorded before page ranges existed fall back to the
                      count of turns, which is what was known at the time. */}
                  {range ?? (entry.pages > 0 ? `${entry.pages} pages turned` : '—')}
                </p>
              </div>
              <span className="shrink-0 text-[0.6875rem] tabular-nums text-ink-muted">
                {formatDuration(entry.seconds)}
              </span>
            </div>
          )

          return (
            <li key={entry.bookId}>
              {book ? (
                <Link
                  to={`/read/${entry.bookId}`}
                  className="block transition-opacity duration-150 hover:opacity-70"
                >
                  {body}
                </Link>
              ) : (
                <div className="opacity-60">{body}</div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function Figure({ value, label }: { value: string; label: string }) {
  return (
    <div className="bg-[var(--surface)] px-4 py-5 text-center">
      <p className="font-display text-[1.75rem] leading-none tracking-[-0.015em] text-ink">{value}</p>
      <p className="mt-1.5 text-[0.6875rem] text-ink-muted">{label}</p>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">{label}</dt>
      <dd className="mt-0.5 tabular-nums text-ink">{value}</dd>
    </div>
  )
}

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

/**
 * A month of reading.
 *
 * Four weights rather than a continuous scale: a heatmap with thirty shades
 * invites comparing Tuesday with a Tuesday three weeks ago, which is not a
 * question anyone has. "Nothing, a little, a while, a lot" is the whole of
 * what this needs to say.
 */
function Calendar({ weeks }: { weeks: Array<Array<{ date: string | null; seconds: number }>> }) {
  return (
    <div>
      <div className="mb-1.5 grid grid-cols-7 gap-1">
        {WEEKDAYS.map((day, i) => (
          <span key={i} className="text-center text-[0.5625rem] uppercase tracking-[0.06em] text-ink-faint">
            {day}
          </span>
        ))}
      </div>
      <div className="grid gap-1">
        {weeks.map((week, w) => (
          <div key={w} className="grid grid-cols-7 gap-1">
            {week.map((cell, d) => (
              <div
                key={d}
                title={cell.date ? `${formatDay(cell.date)} — ${formatDuration(cell.seconds)}` : undefined}
                className={cn(
                  'aspect-square rounded-[3px]',
                  cell.date === null
                    ? 'opacity-0'
                    : cell.seconds === 0
                      ? 'bg-[var(--surface-sunken)]'
                      : cell.seconds < 10 * 60
                        ? 'bg-[var(--accent)]/25'
                        : cell.seconds < 45 * 60
                          ? 'bg-[var(--accent)]/55'
                          : 'bg-[var(--accent)]',
                )}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

function BookRow({
  title,
  author,
  href,
  started,
  lastRead,
  seconds,
  currentPage,
  pageCount,
}: {
  title: string
  author: string
  href: string | null
  started: string | null
  lastRead: string | null
  seconds: number
  currentPage: number
  pageCount: number
}) {
  const body = (
    <div className="py-4">
      <p className="truncate font-ui text-[0.8125rem] font-medium text-ink">{title}</p>
      {author && <p className="mt-0.5 truncate text-[0.75rem] text-ink-muted">{author}</p>}

      <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[0.6875rem] sm:grid-cols-4">
        <Pair label="Started" value={started ? formatDay(started) : '—'} />
        <Pair label="Last read" value={lastRead ? formatDay(lastRead) : '—'} />
        <Pair label="Reading time" value={formatDuration(seconds)} />
        <Pair label="Pages" value={pageCount > 0 ? `${currentPage} / ${pageCount}` : '—'} />
      </dl>
    </div>
  )

  if (!href) return <div className="opacity-60">{body}</div>
  return (
    <Link to={href} className="block transition-opacity duration-150 hover:opacity-75">
      {body}
    </Link>
  )
}

function Pair({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[0.625rem] uppercase tracking-[0.07em] text-ink-faint">{label}</dt>
      <dd className="mt-0.5 tabular-nums text-ink-secondary">{value}</dd>
    </div>
  )
}

function MonthButton({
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
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="grid h-7 w-7 place-items-center rounded-md text-ink-muted transition-colors hover:text-ink disabled:opacity-30 disabled:hover:text-ink-muted"
    >
      {children}
    </button>
  )
}

function shiftMonth(month: string, delta: number): string {
  const [year, m] = month.split('-').map(Number)
  const at = new Date(year, m - 1 + delta, 1)
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}`
}

function monthName(month: string): string {
  const [year, m] = month.split('-').map(Number)
  const at = new Date(year, m - 1, 1)
  const sameYear = at.getFullYear() === new Date().getFullYear()
  return at.toLocaleDateString(undefined, sameYear ? { month: 'long' } : { month: 'long', year: 'numeric' })
}
