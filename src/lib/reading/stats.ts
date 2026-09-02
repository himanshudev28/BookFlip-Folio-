import type { ReadingDay } from '@/types'

/**
 * The arithmetic behind the reading journal.
 *
 * Pure, and separated from both the store and the page, because these are
 * numbers a reader will take at face value. A journal that quietly
 * double-counts a day, or drops the reading someone did at half past midnight,
 * is worse than no journal — it is a confident wrong answer, and nothing on
 * screen would suggest it.
 *
 * Everything here works in the reader's *local* days. That is the only
 * definition of "today" a person recognises, and a UTC one would move late
 * evening reading to tomorrow for everybody east of Greenwich.
 */

/** `YYYY-MM-DD` in local time. */
export function localDay(at: Date = new Date()): string {
  const year = at.getFullYear()
  const month = String(at.getMonth() + 1).padStart(2, '0')
  const day = String(at.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** `YYYY-MM` in local time. */
export function localMonth(at: Date = new Date()): string {
  return localDay(at).slice(0, 7)
}

export interface ReadingTotals {
  seconds: number
  pages: number
  /** Books with at least one day's reading in the range. */
  books: number
  /** Distinct days with any reading at all. */
  days: number
}

export function totals(entries: ReadingDay[]): ReadingTotals {
  const books = new Set<string>()
  const days = new Set<string>()
  let seconds = 0
  let pages = 0

  for (const entry of entries) {
    seconds += entry.seconds
    pages += entry.pagesTurned
    // A book only counts as read if reading actually happened. Opening one and
    // closing it again should not add it to the tally.
    if (entry.seconds > 0 || entry.pagesTurned > 0) {
      books.add(entry.bookId)
      days.add(entry.date)
    }
  }

  return { seconds, pages, books: books.size, days: days.size }
}

export function inMonth(entries: ReadingDay[], month: string): ReadingDay[] {
  return entries.filter((entry) => entry.date.startsWith(month))
}

/**
 * A human duration.
 *
 * Reading time is reported the way someone would say it: hours and minutes
 * once there is an hour, minutes below that, and seconds only under a minute —
 * because "0h 0m" for a first sitting reads as though nothing was recorded.
 */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—'
  if (seconds < 60) return `${Math.round(seconds)}s`

  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m`

  const hours = Math.floor(minutes / 60)
  return `${hours}h ${String(minutes % 60).padStart(2, '0')}m`
}

/** A date for display: "12 Aug", or "12 Aug 2024" if it is not this year. */
export function formatDay(date: string, today: Date = new Date()): string {
  const [year, month, day] = date.split('-').map(Number)
  if (!year || !month || !day) return date
  const at = new Date(year, month - 1, day)
  const options: Intl.DateTimeFormatOptions =
    year === today.getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' }
  return at.toLocaleDateString(undefined, options)
}

export interface CalendarCell {
  /** Null for the blanks before the first and after the last of the month. */
  date: string | null
  seconds: number
}

/**
 * A month laid out as weeks, Monday first.
 *
 * Monday first because the calendar is there to show a reading habit, and a
 * habit is read across a working week; a Sunday-first grid splits every
 * weekend across two rows.
 */
export function monthGrid(month: string, entries: ReadingDay[]): CalendarCell[][] {
  const [year, monthNumber] = month.split('-').map(Number)
  if (!year || !monthNumber) return []

  const byDate = new Map<string, number>()
  for (const entry of entries) {
    if (!entry.date.startsWith(month)) continue
    byDate.set(entry.date, (byDate.get(entry.date) ?? 0) + entry.seconds)
  }

  const first = new Date(year, monthNumber - 1, 1)
  const daysInMonth = new Date(year, monthNumber, 0).getDate()
  // getDay() is Sunday-based; shift so Monday is 0.
  const lead = (first.getDay() + 6) % 7

  const cells: CalendarCell[] = []
  for (let i = 0; i < lead; i++) cells.push({ date: null, seconds: 0 })
  for (let day = 1; day <= daysInMonth; day++) {
    const date = `${year}-${String(monthNumber).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    cells.push({ date, seconds: byDate.get(date) ?? 0 })
  }
  while (cells.length % 7 !== 0) cells.push({ date: null, seconds: 0 })

  const weeks: CalendarCell[][] = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}

export interface BookJournal {
  bookId: string
  seconds: number
  pages: number
  /** First and last local day this book was read. */
  started: string | null
  lastRead: string | null
}

/** One row per book, most recently read first. */
export function byBook(entries: ReadingDay[]): BookJournal[] {
  const map = new Map<string, BookJournal>()

  for (const entry of entries) {
    const current = map.get(entry.bookId) ?? {
      bookId: entry.bookId,
      seconds: 0,
      pages: 0,
      started: null,
      lastRead: null,
    }
    current.seconds += entry.seconds
    current.pages += entry.pagesTurned
    if (entry.seconds > 0 || entry.pagesTurned > 0) {
      if (!current.started || entry.date < current.started) current.started = entry.date
      if (!current.lastRead || entry.date > current.lastRead) current.lastRead = entry.date
    }
    map.set(entry.bookId, current)
  }

  return [...map.values()].sort((a, b) => (b.lastRead ?? '').localeCompare(a.lastRead ?? ''))
}

/**
 * Consecutive days read, counting back from today.
 *
 * Yesterday is allowed to be the most recent day: a streak should not be
 * declared broken at one minute past midnight, before the day it is counting
 * has had any chance to happen.
 */
export function streak(entries: ReadingDay[], today: Date = new Date()): number {
  const read = new Set(entries.filter((e) => e.seconds > 0 || e.pagesTurned > 0).map((e) => e.date))
  if (read.size === 0) return 0

  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  if (!read.has(localDay(cursor))) {
    cursor.setDate(cursor.getDate() - 1)
    if (!read.has(localDay(cursor))) return 0
  }

  let count = 0
  while (read.has(localDay(cursor))) {
    count++
    cursor.setDate(cursor.getDate() - 1)
  }
  return count
}

/* ---------------------------------------------------------------------------
   The timeline
--------------------------------------------------------------------------- */

export interface TimelineEntry {
  bookId: string
  seconds: number
  pages: number
  firstPage: number | null
  lastPage: number | null
}

export interface TimelineDay {
  date: string
  seconds: number
  entries: TimelineEntry[]
}

/**
 * Reading, newest day first, with the books read on each.
 *
 * The shape the journal is actually read in: a person scrolling their own
 * history is asking "what did I do yesterday", not "how does August compare
 * with July". The calendar answers the second question and this answers the
 * first, which is why both exist.
 *
 * Days with nothing on them are dropped rather than rendered empty — a
 * timeline is a list of things that happened, and a run of blank Tuesdays is
 * the same reproach the streak counter was written to avoid.
 */
export function timeline(entries: ReadingDay[], limit = Infinity): TimelineDay[] {
  const byDate = new Map<string, TimelineDay>()

  for (const entry of entries) {
    if (entry.seconds <= 0 && entry.pagesTurned <= 0) continue
    const day = byDate.get(entry.date) ?? { date: entry.date, seconds: 0, entries: [] }
    day.seconds += entry.seconds
    day.entries.push({
      bookId: entry.bookId,
      seconds: entry.seconds,
      pages: entry.pagesTurned,
      firstPage: entry.firstPage,
      lastPage: entry.lastPage,
    })
    byDate.set(entry.date, day)
  }

  const days = [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date))
  // Longest sitting first within a day: on a day spent mostly in one book and
  // dipping into another, the one that was actually read leads.
  for (const day of days) day.entries.sort((a, b) => b.seconds - a.seconds)
  return days.slice(0, limit)
}

/**
 * "Today", "Yesterday", "Monday", "28 Aug" — how far back it is, in the words
 * a person would use for that distance.
 *
 * Weekday names only inside the last week, where "Monday" is unambiguous. Past
 * that it becomes a date, because "Monday" three weeks ago is a puzzle.
 */
export function relativeDay(date: string, today: Date = new Date()): string {
  const [year, month, day] = date.split('-').map(Number)
  if (!year || !month || !day) return date

  const at = new Date(year, month - 1, day)
  const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const days = Math.round((midnight.getTime() - at.getTime()) / 86400000)

  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days > 1 && days < 7) return at.toLocaleDateString(undefined, { weekday: 'long' })
  return formatDay(date, today)
}

/**
 * "Pages 201 → 214", or "Page 201" for a day that stayed put.
 *
 * Null when the day predates the page range being recorded at all — the
 * journal says nothing rather than inventing a span, because a made-up range
 * is indistinguishable from a real one on the page.
 */
export function formatPageRange(firstPage: number | null, lastPage: number | null): string | null {
  if (firstPage === null || lastPage === null) return null
  if (firstPage === lastPage) return `Page ${firstPage}`
  return `Pages ${firstPage} → ${lastPage}`
}
