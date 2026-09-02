import { useEffect, useState } from 'react'
import { highlightsRepo, notesRepo, readingRepo } from '@/lib/db'
import { localDay } from '@/lib/reading/stats'

export { describeMarks } from '@/lib/notes'

export interface BookMemory {
  /** The local day of the last sitting, `YYYY-MM-DD`. */
  date: string
  seconds: number
  firstPage: number | null
  lastPage: number | null
  highlights: number
  notes: number
}

/**
 * What happened here last time (spec §25).
 *
 * Gathered once, when the book finishes opening, and then frozen. That is not
 * an optimisation — it is the only way the answer can be right. The reading
 * clock starts writing to *this* session within seconds of the book appearing,
 * so a live query would watch "last time" turn into "just now" while the reader
 * was still reading the sentence about it.
 *
 * Everything counted is scoped to that one day: the passages marked and the
 * notes written during the last sitting, not the totals for the book. "You
 * highlighted 3 passages" means three that evening; as a lifetime total it
 * would say the same thing every time the book was opened, forever.
 */
export function useBookMemory(bookId: string | undefined, ready: boolean): BookMemory | null {
  const [memory, setMemory] = useState<BookMemory | null>(null)

  useEffect(() => {
    if (!bookId || !ready) return
    let cancelled = false

    void (async () => {
      const day = await readingRepo.lastDay(bookId)
      if (cancelled || !day) return

      const onThatDay = (at: number) => localDay(new Date(at)) === day.date
      const [highlights, notes] = await Promise.all([
        highlightsRepo.forBook(bookId).then((all) => all.filter((h) => onThatDay(h.createdAt))),
        notesRepo.forBookOnDay(bookId, onThatDay),
      ])
      if (cancelled) return

      setMemory({
        date: day.date,
        seconds: day.seconds,
        firstPage: day.firstPage,
        lastPage: day.lastPage,
        highlights: highlights.length,
        notes: notes.length,
      })
    })()

    return () => {
      cancelled = true
    }
    // Deliberately keyed on the book alone. Re-running on anything else is the
    // bug described above.
  }, [bookId, ready])

  return memory
}
