import { useEffect, useState } from 'react'
import { Check, Plus } from 'lucide-react'
import { Sheet } from '@/components/ui/Sheet'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Field'
import { collectionsRepo } from '@/lib/db'
import { hueColor, SUGGESTED_COLLECTIONS } from '@/lib/collections'
import { cn } from '@/lib/cn'
import type { BookSummary, Collection } from '@/types'

/**
 * Filing a book from the book itself.
 *
 * The rail's drag and drop is the better gesture, and it is the one that does
 * not exist on a phone — there is no HTML drag on touch, and there is no rail
 * to drop onto. So this is not a fallback bolted on for accessibility; for
 * every reader on a phone it *is* the way collections work, and it has to be
 * as good as the drag: every shelf on one screen, multi-select, and a way to
 * make a new one without leaving.
 */
export function CollectionPicker({
  book,
  collections,
  open,
  onClose,
}: {
  book: BookSummary | undefined
  collections: Collection[]
  open: boolean
  onClose: () => void
}) {
  const [selected, setSelected] = useState<string[]>([])
  const [creating, setCreating] = useState(false)
  const [draft, setDraft] = useState('')

  // Seeded from the book each time the sheet opens, not on every render: the
  // live query behind `book` updates the moment a change is saved, and taking
  // the value from it continuously would fight the reader's own tapping.
  useEffect(() => {
    if (open && book) {
      setSelected(book.collectionIds)
      setCreating(false)
      setDraft('')
    }
  }, [open, book?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!book) return null

  function toggle(id: string) {
    setSelected((current) =>
      current.includes(id) ? current.filter((c) => c !== id) : [...current, id],
    )
  }

  async function addNew(name: string) {
    const trimmed = name.trim()
    if (!trimmed) return
    const id = await collectionsRepo.create(trimmed)
    setSelected((current) => (current.includes(id) ? current : [...current, id]))
    setDraft('')
    setCreating(false)
  }

  async function save() {
    if (book) await collectionsRepo.setBookCollections(book.id, selected)
    onClose()
  }

  const empty = collections.length === 0

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Add to collections"
      subtitle={book.title}
      width="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      {empty && !creating && (
        <div className="mb-5">
          <p className="mb-3 text-[0.8125rem] leading-relaxed text-ink-muted">
            You have no collections yet. Start with one of these, or make your own.
          </p>
          <div className="flex flex-wrap gap-2">
            {SUGGESTED_COLLECTIONS.map((name) => (
              <button
                key={name}
                onClick={() => void addNew(name)}
                className="rounded-full border border-dashed border-[var(--rule-strong)] px-3 py-1.5 text-[0.75rem] text-ink-muted transition-colors duration-150 hover:border-[var(--accent)] hover:text-ink"
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      )}

      <ul className="flex flex-col gap-0.5">
        {collections.map((collection) => {
          const on = selected.includes(collection.id)
          return (
            <li key={collection.id}>
              <button
                onClick={() => toggle(collection.id)}
                aria-pressed={on}
                className={cn(
                  'flex w-full items-center gap-3 rounded-lg px-2.5 py-2.5 text-left text-[0.875rem] transition-colors duration-150',
                  on ? 'bg-[var(--accent-wash)] text-ink' : 'text-ink-secondary hover:bg-[var(--surface-sunken)]',
                )}
              >
                <span
                  aria-hidden
                  className="h-3 w-3 shrink-0 rounded-[2px]"
                  style={{ background: hueColor(collection.hue) }}
                />
                <span className="min-w-0 flex-1 truncate">{collection.name}</span>
                <span
                  className={cn(
                    'grid h-5 w-5 shrink-0 place-items-center rounded-full border transition-colors duration-150',
                    on
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'border-[var(--rule-strong)]',
                  )}
                >
                  {on && <Check size={12} strokeWidth={2.6} />}
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      {creating ? (
        <div className="mt-2 px-0.5">
          <Input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Collection name"
            aria-label="New collection name"
            onKeyDown={(e) => {
              if (e.key === 'Enter') void addNew(draft)
              if (e.key === 'Escape') {
                setDraft('')
                setCreating(false)
              }
            }}
            onBlur={() => void addNew(draft)}
          />
        </div>
      ) : (
        <button
          onClick={() => setCreating(true)}
          className="mt-2 flex items-center gap-2 rounded-lg px-2.5 py-2 text-[0.8125rem] text-ink-muted transition-colors duration-150 hover:bg-[var(--surface-sunken)] hover:text-ink"
        >
          <Plus size={15} strokeWidth={1.8} />
          New collection
        </button>
      )}
    </Sheet>
  )
}
