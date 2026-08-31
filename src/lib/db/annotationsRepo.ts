import { db, newId } from './schema'
import type { Annotation, BookId, StrokePoint } from '@/types'

export type NewAnnotation = Omit<Annotation, 'id' | 'createdAt'>

export const annotationsRepo = {
  async add(input: NewAnnotation): Promise<string> {
    const stroke: Annotation = { ...input, id: newId(), createdAt: Date.now() }
    await db.annotations.add(stroke)
    return stroke.id
  },

  /** Hot path: the reader asks for one page's ink on every turn. */
  forPage(bookId: BookId, pageNumber: number): Promise<Annotation[]> {
    return db.annotations.where('[bookId+pageNumber]').equals([bookId, pageNumber]).toArray()
  },

  forBook(bookId: BookId): Promise<Annotation[]> {
    return db.annotations.where('bookId').equals(bookId).sortBy('pageNumber')
  },

  async remove(ids: string[]): Promise<void> {
    if (ids.length) await db.annotations.bulkDelete(ids)
  },

  /** Removes every stroke on a page — the "clear this page" action. */
  async clearPage(bookId: BookId, pageNumber: number): Promise<void> {
    await db.annotations.where('[bookId+pageNumber]').equals([bookId, pageNumber]).delete()
  },

  /**
   * Strokes passing within `radius` of a point, in normalised page units.
   *
   * The eraser works on whole strokes rather than on pixels. Splitting a
   * stroke where it is rubbed would be closer to a real eraser, but it turns
   * one record into many and makes undo incomprehensible; lifting the whole
   * mark is what a reader actually expects from a marker they drew a moment
   * ago.
   */
  hitTest(strokes: Annotation[], at: StrokePoint, radius: number): string[] {
    const hits: string[] = []
    for (const stroke of strokes) {
      const reach = radius + stroke.width / 2
      if (stroke.points.some((p) => Math.hypot(p.x - at.x, p.y - at.y) <= reach)) hits.push(stroke.id)
    }
    return hits
  },
}
