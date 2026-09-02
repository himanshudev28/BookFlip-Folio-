import type { Note } from '@/types'

/**
 * The parts of the notes area that are pure arithmetic on text.
 *
 * Separated from the store for the usual reason and one extra: `notesRepo`
 * imports Dexie, which builds a database on import, so nothing that touches it
 * can be unit-tested in a plain Node process. These are the pieces worth
 * testing, so they live where the tests can reach them.
 */

/**
 * A title for a note that was never given one.
 *
 * Taken from the first sentence of the body rather than left blank, because an
 * untitled note in a list of notes is a blank line the reader has to open to
 * identify. Cut at a sentence end where there is one nearby, at a word
 * boundary otherwise — never mid-word, which is what makes a truncation look
 * like a bug rather than a summary.
 */
export function deriveTitle(body: string, limit = 64): string {
  const text = body.replace(/\s+/g, ' ').trim()
  if (!text) return 'Untitled note'
  if (text.length <= limit) return text

  const sentence = text.slice(0, limit + 20).search(/[.!?](\s|$)/)
  if (sentence > 12 && sentence <= limit) return text.slice(0, sentence + 1)

  const cut = text.lastIndexOf(' ', limit)
  return `${text.slice(0, cut > 20 ? cut : limit).trimEnd()}…`
}

/** Tags typed as free text: split, trimmed, de-duplicated, and never empty. */
export function parseTags(input: string): string[] {
  const tags = input
    .split(/[,\n]/)
    .map((tag) => tag.trim().replace(/^#+/, ''))
    .filter(Boolean)
  return [...new Set(tags)]
}

/**
 * Every tag in use, with how often — the vocabulary the reader has actually
 * built, rather than a list they were asked to maintain.
 */
export function tagCounts(notes: Note[]): Array<{ tag: string; count: number }> {
  const counts = new Map<string, number>()
  for (const note of notes) {
    for (const tag of note.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
}

/**
 * Case-insensitive match across everything a note carries in words — including
 * the quoted passage and the book it came from, because "that thing I wrote
 * about Atomic Habits" is how people actually look for a note.
 */
export function filterNotes(notes: Note[], query: string): Note[] {
  const q = query.trim().toLowerCase()
  if (!q) return notes
  return notes.filter((note) =>
    [note.title, note.body, note.sourceText, note.sourceTitle, ...note.tags].some((field) =>
      field.toLowerCase().includes(q),
    ),
  )
}

/**
 * "You highlighted 3 passages and added 1 note."
 *
 * Null when neither happened, so the card can leave the line out rather than
 * print "You highlighted 0 passages", which is a sentence about nothing.
 */
export function describeMarks(highlights: number, notes: number): string | null {
  const parts: string[] = []
  if (highlights > 0) parts.push(`highlighted ${highlights} ${highlights === 1 ? 'passage' : 'passages'}`)
  if (notes > 0) parts.push(`added ${notes} ${notes === 1 ? 'note' : 'notes'}`)
  if (parts.length === 0) return null
  return `You ${parts.join(' and ')}.`
}
