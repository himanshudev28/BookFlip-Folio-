import { useEffect, useRef, useState } from 'react'
import { ImagePlus } from 'lucide-react'
import { Sheet } from '@/components/ui/Sheet'
import { Button } from '@/components/ui/Button'
import { Input, Label, Textarea } from '@/components/ui/Field'
import { BookCover } from './BookCover'
import { booksRepo } from '@/lib/db'
import type { BookSummary } from '@/types'

/**
 * Metadata editing (spec §19). The original PDF is never touched — only the
 * library record around it. The cover can be replaced with any image the user
 * picks; we keep it as a Blob, same as a generated one.
 */
export function EditBookSheet({
  book,
  open,
  onClose,
}: {
  book: BookSummary | undefined
  open: boolean
  onClose: () => void
}) {
  const [title, setTitle] = useState('')
  const [author, setAuthor] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('')
  const [tags, setTags] = useState('')
  const [cover, setCover] = useState<Blob | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  // Reset the form whenever a different book is opened, not on every render.
  useEffect(() => {
    if (!book || !open) return
    setTitle(book.title)
    setAuthor(book.author)
    setDescription(book.description)
    setCategory(book.category)
    setTags(book.tags.join(', '))
    setCover(book.cover)
  }, [book, open])

  async function save() {
    if (!book) return
    await booksRepo.updateMeta(book.id, {
      title: title.trim() || 'Untitled',
      author: author.trim(),
      description: description.trim(),
      category: category.trim(),
      tags: tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      cover,
    })
    onClose()
  }

  function pickCover(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (file && file.type.startsWith('image/')) setCover(file)
    e.target.value = ''
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Edit details"
      subtitle="The PDF itself is left untouched."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save}>
            Save changes
          </Button>
        </>
      }
    >
      {book && (
        <div className="space-y-5">
          <div className="flex gap-4">
            <div className="w-[92px] shrink-0">
              <BookCover
                title={title || book.title}
                author={author}
                cover={cover}
                pageCount={book.pageCount}
                className="shadow-[var(--shadow-book)]"
              />
              <button
                onClick={() => fileRef.current?.click()}
                className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--rule)] py-1.5 text-[0.6875rem] text-ink-muted transition-colors hover:border-[var(--rule-strong)] hover:text-ink"
              >
                <ImagePlus size={13} strokeWidth={1.6} />
                Replace
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={pickCover}
                className="hidden"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-3.5">
              <div>
                <Label htmlFor="edit-title">Title</Label>
                <Input id="edit-title" value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="edit-author">Author</Label>
                <Input id="edit-author" value={author} onChange={(e) => setAuthor(e.target.value)} />
              </div>
            </div>
          </div>

          <div>
            <Label htmlFor="edit-desc">Description</Label>
            <Textarea
              id="edit-desc"
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What is this book about?"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="edit-cat">Category</Label>
              <Input
                id="edit-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Fiction"
              />
            </div>
            <div>
              <Label htmlFor="edit-tags">Tags</Label>
              <Input
                id="edit-tags"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="comma, separated"
              />
            </div>
          </div>

          <p className="border-t border-[var(--rule)] pt-4 text-[0.75rem] leading-relaxed text-ink-faint">
            {book.fileName} · {book.pageCount} pages
          </p>
        </div>
      )}
    </Sheet>
  )
}
