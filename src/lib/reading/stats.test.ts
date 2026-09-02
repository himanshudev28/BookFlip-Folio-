import test from 'node:test'
import assert from 'node:assert/strict'
import {
  byBook,
  formatDay,
  formatDuration,
  formatPageRange,
  localDay,
  monthGrid,
  relativeDay,
  streak,
  timeline,
  totals,
} from './stats.ts'
import type { ReadingDay } from '@/types'

function day(
  bookId: string,
  date: string,
  seconds: number,
  pagesTurned = 0,
  firstPage: number | null = null,
  lastPage: number | null = null,
): ReadingDay {
  return { id: `${bookId}:${date}`, bookId, date, seconds, pagesTurned, firstPage, lastPage }
}

test('local day is the reader’s own day, not a UTC one', () => {
  // Late on the 12th locally. A UTC-based day would call this the 13th for
  // anyone east of Greenwich, moving an evening's reading to tomorrow.
  assert.equal(localDay(new Date(2025, 7, 12, 23, 45)), '2025-08-12')
  assert.equal(localDay(new Date(2025, 0, 1, 0, 5)), '2025-01-01')
})

test('totals sum time and pages and count distinct books and days', () => {
  const t = totals([
    day('a', '2025-08-01', 600, 12),
    day('a', '2025-08-02', 900, 20),
    day('b', '2025-08-02', 300, 5),
  ])
  assert.equal(t.seconds, 1800)
  assert.equal(t.pages, 37)
  assert.equal(t.books, 2)
  assert.equal(t.days, 2, 'two books on one day is still one day of reading')
})

test('a book opened but not read does not count as read', () => {
  const t = totals([day('a', '2025-08-01', 0, 0)])
  assert.equal(t.books, 0)
  assert.equal(t.days, 0)
})

test('durations read the way a person says them', () => {
  assert.equal(formatDuration(0), '—')
  assert.equal(formatDuration(-5), '—')
  assert.equal(formatDuration(40), '40s')
  assert.equal(formatDuration(60 * 42), '42m')
  assert.equal(formatDuration(60 * 60 * 6 + 60 * 42), '6h 42m')
  // Minutes are padded so a column of times stays aligned.
  assert.equal(formatDuration(60 * 60 * 4 + 60 * 5), '4h 05m')
})

test('the month grid is Monday-first and padded to whole weeks', () => {
  // 1 August 2025 was a Friday.
  const weeks = monthGrid('2025-08', [])
  assert.equal(weeks[0].length, 7)
  assert.equal(weeks[0][0].date, null, 'the week before the 1st starts blank')
  assert.equal(weeks[0][4].date, '2025-08-01', 'Friday is the fifth Monday-first column')
  for (const week of weeks) assert.equal(week.length, 7)
})

test('the month grid holds every day of the month exactly once', () => {
  const dates = monthGrid('2025-08', []).flat().map((c) => c.date).filter(Boolean)
  assert.equal(dates.length, 31)
  assert.equal(new Set(dates).size, 31)
})

test('the month grid sums a day across books and ignores other months', () => {
  const weeks = monthGrid('2025-08', [
    day('a', '2025-08-04', 600),
    day('b', '2025-08-04', 300),
    day('a', '2025-09-04', 999),
  ])
  const fourth = weeks.flat().find((c) => c.date === '2025-08-04')
  assert.equal(fourth?.seconds, 900)
})

test('February in a leap year', () => {
  const dates = monthGrid('2024-02', []).flat().filter((c) => c.date)
  assert.equal(dates.length, 29)
})

test('per-book rows carry first and last read, newest first', () => {
  const rows = byBook([
    day('a', '2025-08-12', 600, 10),
    day('a', '2025-08-31', 900, 14),
    day('b', '2025-08-20', 300, 4),
  ])
  assert.deepEqual(rows.map((r) => r.bookId), ['a', 'b'])
  assert.equal(rows[0].started, '2025-08-12')
  assert.equal(rows[0].lastRead, '2025-08-31')
  assert.equal(rows[0].seconds, 1500)
  assert.equal(rows[0].pages, 24)
})

test('an empty day does not become a book’s start date', () => {
  const [row] = byBook([day('a', '2025-08-01', 0, 0), day('a', '2025-08-09', 600, 3)])
  assert.equal(row.started, '2025-08-09')
})

test('streaks count back from today', () => {
  const today = new Date(2025, 7, 31)
  const run = [day('a', '2025-08-29', 60), day('a', '2025-08-30', 60), day('a', '2025-08-31', 60)]
  assert.equal(streak(run, today), 3)
})

test('a streak survives today not having happened yet', () => {
  // Just past midnight: yesterday was read, today has not started.
  const today = new Date(2025, 7, 31, 0, 1)
  assert.equal(streak([day('a', '2025-08-29', 60), day('a', '2025-08-30', 60)], today), 2)
})

test('a streak breaks after a missed day', () => {
  const today = new Date(2025, 7, 31)
  assert.equal(streak([day('a', '2025-08-20', 60), day('a', '2025-08-31', 60)], today), 1)
  assert.equal(streak([day('a', '2025-08-01', 60)], today), 0)
  assert.equal(streak([], today), 0)
})

test('a streak crosses a month boundary', () => {
  const today = new Date(2025, 8, 1)
  assert.equal(streak([day('a', '2025-08-31', 60), day('a', '2025-09-01', 60)], today), 2)
})

/* --- the timeline -------------------------------------------------------- */

test('the timeline groups by day, newest first, longest sitting first', () => {
  const days = timeline([
    day('a', '2025-08-01', 600, 8, 10, 18),
    day('b', '2025-08-03', 300, 4, 1, 5),
    day('a', '2025-08-03', 1200, 14, 187, 201),
  ])

  assert.deepEqual(days.map((d) => d.date), ['2025-08-03', '2025-08-01'])
  assert.equal(days[0].seconds, 1500)
  assert.deepEqual(days[0].entries.map((e) => e.bookId), ['a', 'b'])
})

test('a day that was opened and not read does not appear in the timeline', () => {
  assert.deepEqual(timeline([day('a', '2025-08-01', 0, 0)]), [])
})

test('the timeline can be capped without losing the newest days', () => {
  const entries = [
    day('a', '2025-08-01', 60, 1),
    day('a', '2025-08-02', 60, 1),
    day('a', '2025-08-03', 60, 1),
  ]
  assert.deepEqual(timeline(entries, 2).map((d) => d.date), ['2025-08-03', '2025-08-02'])
})

test('recent days are named the way a person would name them', () => {
  const today = new Date(2025, 7, 20) // Wednesday 20 August 2025
  assert.equal(relativeDay('2025-08-20', today), 'Today')
  assert.equal(relativeDay('2025-08-19', today), 'Yesterday')
  // Within the week, a weekday name is unambiguous.
  assert.equal(relativeDay('2025-08-17', today), new Date(2025, 7, 17).toLocaleDateString(undefined, { weekday: 'long' }))
  // Beyond it, "Sunday" would be a puzzle, so it becomes a date.
  assert.equal(relativeDay('2025-08-10', today), formatDay('2025-08-10', today))
})

test('a page range reads as a span, a point, or nothing at all', () => {
  assert.equal(formatPageRange(201, 214), 'Pages 201 → 214')
  assert.equal(formatPageRange(201, 201), 'Page 201')
  // A day recorded before ranges existed must not invent one.
  assert.equal(formatPageRange(null, null), null)
  assert.equal(formatPageRange(3, null), null)
})
