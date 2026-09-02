import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Sheet } from '@/components/ui/Sheet'
import { Button } from '@/components/ui/Button'
import { Input, Label, Textarea } from '@/components/ui/Field'
import { notesRepo } from '@/lib/db'
import { parseTags } from '@/hooks/useNotes'
import type { BookSummary, Note } from '@/types'

/**
 * What a composer is opened with.
 *
 * Either an existing note, or the beginnings of one — a passage the reader was
 * looking at, the book and page they were on. The seed is what makes writing a
 * note from inside a book one action rather than a form to fill in.
 */
export interface NoteSeed {
  bookId?: string | null
  pageNumber?: number | null
  sourceTitle?: string
  sourceText?: string
  title?: string
  body?: string
}

export function NoteComposer({
  open,
  note,
  seed,
  books,
  onClose,
}: {
  open: boolean
  /** The note being edited, or undefined to write a new one. */
  note?: Note
  seed?: NoteSeed
  books: BookSummary[]
  onClose: () => void
}) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [bookId, setBookId] = useState<string>('')
  const [pageNumber, setPageNumber] = useState<string>('')
  const [tags, setTags] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

  // Loaded when the sheet opens and not again. The notes list behind it is a
  // live query, so re-seeding on every change would overwrite what is being
  // typed with what was last saved.
  useEffect(() => {
    if (!open) return
    setConfirmDelete(false)
    setTitle(note?.title ?? seed?.title ?? '')
    setBody(note?.body ?? seed?.body ?? '')
    setBookId(note?.bookId ?? seed?.bookId ?? '')
    const page = note?.pageNumber ?? seed?.pageNumber ?? null
    setPageNumber(page === null ? '' : String(page))
    setTags((note?.tags ?? []).join(', '))
  }, [open, note?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const quote = note?.sourceText ?? seed?.sourceText ?? ''
  const canSave = body.trim().length > 0 || title.trim().length > 0

  async function save() {
    if (!canSave) return
    const page = pageNumber.trim() ? Number(pageNumber) : null
    const chosen = books.find((b) => b.id === bookId)

    if (note) {
      await notesRepo.update(note.id, {
        title: title.trim() || note.title,
        body,
        bookId: bookId || null,
        pageNumber: Number.isFinite(page) ? page : null,
        // Re-stamped when the book changes, so the citation matches the source
        // it now claims rather than the one it used to have.
        sourceTitle: chosen?.title ?? (bookId ? note.sourceTitle : ''),
        tags: parseTags(tags),
      })
    } else {
      await notesRepo.add({
        title: title.trim() || undefined,
        body,
        bookId: bookId || null,
        pageNumber: Number.isFinite(page) ? page : null,
        sourceTitle: chosen?.title ?? seed?.sourceTitle ?? '',
        sourceText: quote,
        tags: parseTags(tags),
      })
    }
    onClose()
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={note ? 'Edit note' : 'New note'}
      subtitle={note ? undefined : 'An idea of your own, kept beside the rest.'}
      footer={
        <>
          {note && (
            <Button
              variant="ghost"
              className={confirmDelete ? 'text-[#a13b3b]' : 'mr-auto text-ink-faint'}
              onClick={() => {
                if (!confirmDelete) {
                  setConfirmDelete(true)
                  return
                }
                void notesRepo.remove(note.id).then(onClose)
              }}
            >
              <Trash2 size={14} strokeWidth={1.8} />
              {confirmDelete ? 'Delete for good' : 'Delete'}
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!canSave} onClick={() => void save()}>
            {note ? 'Save' : 'Keep it'}
          </Button>
        </>
      }
    >
      {/* The passage the note came from, if it came from one. Shown but not
          editable: it is a quotation, and a quotation you can retype is not a
          quotation any more. */}
      {quote && (
        <blockquote className="mb-5 border-l-2 border-[var(--accent)] pl-4 font-reader text-[0.875rem] leading-[1.7] text-ink-secondary">
          {quote}
        </blockquote>
      )}

      <div className="mb-4">
        <Label htmlFor="note-title">Title</Label>
        <Input
          id="note-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Identity-based habits"
        />
        {!title.trim() && body.trim() && (
          <p className="mt-1.5 text-[0.6875rem] text-ink-faint">
            Left blank, the first line becomes the title.
          </p>
        )}
      </div>

      <div className="mb-4">
        <Label htmlFor="note-body">Note</Label>
        <Textarea
          id="note-body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={9}
          placeholder="What you actually think about it."
        />
      </div>

      <div className="mb-4 grid grid-cols-[1fr_84px] gap-3">
        <div>
          <Label htmlFor="note-book">From</Label>
          <select
            id="note-book"
            value={bookId}
            onChange={(e) => setBookId(e.target.value)}
            className="h-10 w-full rounded-lg border border-transparent bg-[var(--surface-sunken)] px-3 text-[0.875rem] text-ink focus:border-[var(--rule-strong)] focus:bg-[var(--surface-raised)] focus:outline-none"
          >
            <option value="">No book in particular</option>
            {books.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor="note-page">Page</Label>
          <Input
            id="note-page"
            type="number"
            min={1}
            inputMode="numeric"
            value={pageNumber}
            onChange={(e) => setPageNumber(e.target.value)}
            disabled={!bookId}
            placeholder="—"
          />
        </div>
      </div>

      <div>
        <Label htmlFor="note-tags">Tags</Label>
        <Input
          id="note-tags"
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          placeholder="habits, systems"
        />
      </div>
    </Sheet>
  )
}
