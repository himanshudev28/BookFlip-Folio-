import { db, newId } from './schema'
import type { BookId, Highlight, HighlightColor } from '@/types'

export type NewHighlightInput = Omit<Highlight, 'id' | 'createdAt'>

export const highlightsRepo = {
  async add(input: NewHighlightInput): Promise<string> {
    const highlight: Highlight = { ...input, id: newId(), createdAt: Date.now() }
    await db.highlights.add(highlight)
    return highlight.id
  },

  /** Hot path: the reader asks for one page's highlights on every turn. */
  forPage(bookId: BookId, pageNumber: number): Promise<Highlight[]> {
    return db.highlights.where('[bookId+pageNumber]').equals([bookId, pageNumber]).toArray()
  },

  forBook(bookId: BookId): Promise<Highlight[]> {
    return db.highlights.where('bookId').equals(bookId).sortBy('pageNumber')
  },

  async listRecent(): Promise<Highlight[]> {
    return (await db.highlights.orderBy('createdAt').reverse().toArray())
  },

  async setNote(id: string, note: string): Promise<void> {
    await db.highlights.update(id, { note })
  },

  async setColor(id: string, color: HighlightColor): Promise<void> {
    await db.highlights.update(id, { color })
  },

  async remove(id: string): Promise<void> {
    await db.highlights.delete(id)
  },

  count(): Promise<number> {
    return db.highlights.count()
  },
}
