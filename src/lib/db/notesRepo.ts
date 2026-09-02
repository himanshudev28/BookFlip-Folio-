import { db, newId } from './schema'
import { deriveTitle } from '@/lib/notes'
import type { BookId, Note } from '@/types'

export interface NewNoteInput {
  title?: string
  body: string
  bookId?: BookId | null
  pageNumber?: number | null
  sourceTitle?: string
  sourceText?: string
  tags?: string[]
}

export const notesRepo = {
  async add(input: NewNoteInput): Promise<string> {
    const now = Date.now()
    const note: Note = {
      id: newId(),
      title: input.title?.trim() || deriveTitle(input.body),
      body: input.body,
      bookId: input.bookId ?? null,
      pageNumber: input.pageNumber ?? null,
      sourceTitle: input.sourceTitle ?? '',
      sourceText: input.sourceText ?? '',
      tags: input.tags ?? [],
      createdAt: now,
      updatedAt: now,
    }
    await db.notes.add(note)
    return note.id
  },

  get(id: string): Promise<Note | undefined> {
    return db.notes.get(id)
  },

  /** Most recently written first — a notebook is read from the back. */
  listRecent(): Promise<Note[]> {
    return db.notes.orderBy('updatedAt').reverse().toArray()
  },

  forBook(bookId: BookId): Promise<Note[]> {
    return db.notes.where('bookId').equals(bookId).reverse().sortBy('createdAt')
  },

  /**
   * Notes written about a book on one local day.
   *
   * Used by the reader's "last time you were here" card. Filtered in memory
   * over one book's notes rather than indexed on the day: there is no date
   * column to index — a note carries an instant, and which local day that falls
   * in is a question only the reader's own clock can answer.
   */
  async forBookOnDay(bookId: BookId, isDay: (at: number) => boolean): Promise<Note[]> {
    const notes = await db.notes.where('bookId').equals(bookId).toArray()
    return notes.filter((note) => isDay(note.createdAt))
  },

  async update(id: string, patch: Partial<Omit<Note, 'id' | 'createdAt'>>): Promise<void> {
    await db.notes.update(id, { ...patch, updatedAt: Date.now() })
  },

  async remove(id: string): Promise<void> {
    await db.notes.delete(id)
  },

  count(): Promise<number> {
    return db.notes.count()
  },
}
