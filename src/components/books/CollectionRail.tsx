import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { BookOpen, Bookmark, Check, Library, Pencil, Plus, Trash2 } from 'lucide-react'
import { Input } from '@/components/ui/Field'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { maybe, micro } from '@/lib/motion'
import { cn } from '@/lib/cn'
import {
  collectionSelection,
  hueColor,
  SMART_SHELVES,
  SUGGESTED_COLLECTIONS,
  type ShelfSelection,
} from '@/lib/collections'
import {
  droppedBookId,
  droppedCollectionId,
  isBookDrag,
  isCollectionDrag,
  startCollectionDrag,
} from '@/lib/dnd'
import type { Collection } from '@/types'

const SHELF_ICONS = {
  all: Library,
  reading: BookOpen,
  finished: Check,
  want: Bookmark,
} as const

export interface CollectionRailProps {
  collections: Collection[]
  counts: Map<ShelfSelection, number>
  selection: ShelfSelection
  onSelect: (selection: ShelfSelection) => void
  onCreate: (name: string) => void
  onRename: (id: string, name: string) => void
  onDelete: (collection: Collection) => void
  onReorder: (id: string, before: string | null, after: string | null) => void
  /** A book was dropped on a shelf. `null` means the drop was not accepted. */
  onDropBook: (selection: ShelfSelection, bookId: string) => void
}

/**
 * The shelves, down the side of the library.
 *
 * Two kinds of row, drawn the same because to the reader they are the same
 * thing — a place to look. The first four are questions the app answers on its
 * own (see `SMART_SHELVES`); the rest are the reader's, and are the ones a book
 * can be dropped onto.
 *
 * "Finished" is the exception: it takes a drop too, because marking a book read
 * is exactly the gesture of putting it on that shelf, and it is the one smart
 * shelf whose answer the reader is allowed to disagree with. The other three
 * are not drop targets, because there is nothing honest to do with the drop —
 * you cannot make a book unread by filing it.
 */
export function CollectionRail({
  collections,
  counts,
  selection,
  onSelect,
  onCreate,
  onRename,
  onDelete,
  onReorder,
  onDropBook,
}: CollectionRailProps) {
  const reduced = useReducedMotion()
  const [creating, setCreating] = useState(false)
  const [draft, setDraft] = useState('')
  const [renaming, setRenaming] = useState<string | null>(null)
  const [over, setOver] = useState<ShelfSelection | null>(null)
  const [dragging, setDragging] = useState<string | null>(null)
  const [insertAt, setInsertAt] = useState<{ id: string; side: 'before' | 'after' } | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (creating || renaming) inputRef.current?.focus()
  }, [creating, renaming])

  function submitDraft() {
    const name = draft.trim()
    if (name) onCreate(name)
    setDraft('')
    setCreating(false)
  }

  /** Book drops are accepted by user collections and by "Finished". */
  function acceptsBooks(target: ShelfSelection): boolean {
    return target === 'finished' || target.startsWith('collection:')
  }

  function bookDropHandlers(target: ShelfSelection) {
    if (!acceptsBooks(target)) return {}
    return {
      onDragOver: (e: React.DragEvent) => {
        if (!isBookDrag(e)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
        setOver(target)
      },
      onDragLeave: (e: React.DragEvent) => {
        // Crossing from the row's label to its hover actions is not leaving it.
        if ((e.currentTarget as Node).contains(e.relatedTarget as Node)) return
        setOver((current) => (current === target ? null : current))
      },
      onDrop: (e: React.DragEvent) => {
        if (!isBookDrag(e)) return
        e.preventDefault()
        e.stopPropagation()
        setOver(null)
        const id = droppedBookId(e)
        if (id) onDropBook(target, id)
      },
    }
  }

  return (
    <nav aria-label="Shelves" className="flex flex-col gap-1">
      <h2 className="px-2.5 pb-1.5 font-ui text-[0.625rem] font-medium uppercase tracking-[0.15em] text-ink-faint">
        My library
      </h2>

      {SMART_SHELVES.map((shelf) => {
        const Icon = SHELF_ICONS[shelf.id]
        return (
          <Row
            key={shelf.id}
            icon={<Icon size={15} strokeWidth={selection === shelf.id ? 1.9 : 1.55} />}
            label={shelf.label}
            count={counts.get(shelf.id) ?? 0}
            active={selection === shelf.id}
            highlighted={over === shelf.id}
            onClick={() => onSelect(shelf.id)}
            dropProps={bookDropHandlers(shelf.id)}
          />
        )
      })}

      <div className="mt-4 flex items-center justify-between px-2.5 pb-1">
        <h2 className="font-ui text-[0.625rem] font-medium uppercase tracking-[0.15em] text-ink-faint">
          Collections
        </h2>
        <button
          onClick={() => setCreating(true)}
          aria-label="New collection"
          title="New collection"
          className="-mr-1 grid h-5 w-5 place-items-center rounded-full text-ink-faint transition-colors duration-150 hover:bg-[var(--accent-wash)] hover:text-ink"
        >
          <Plus size={13} strokeWidth={2} />
        </button>
      </div>

      {/* Nothing filed yet: offer a few shelves rather than an explanation. */}
      {collections.length === 0 && !creating && (
        <div className="px-2.5 pb-1">
          <p className="mb-2 text-[0.75rem] leading-relaxed text-ink-muted">
            Shelves of your own. Drag a book onto one to file it.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {SUGGESTED_COLLECTIONS.map((name) => (
              <button
                key={name}
                onClick={() => onCreate(name)}
                className="rounded-full border border-dashed border-[var(--rule-strong)] px-2.5 py-1 text-[0.6875rem] text-ink-muted transition-colors duration-150 hover:border-[var(--accent)] hover:text-ink"
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      )}

      <ul
        className="flex flex-col gap-0.5"
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setInsertAt(null)
        }}
      >
        {collections.map((collection) => {
          const target = collectionSelection(collection.id)
          const isRenaming = renaming === collection.id

          if (isRenaming) {
            return (
              <li key={collection.id} className="px-0.5 py-0.5">
                <Input
                  ref={inputRef}
                  defaultValue={collection.name}
                  aria-label="Collection name"
                  className="h-8 text-[0.8125rem]"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      onRename(collection.id, (e.target as HTMLInputElement).value)
                      setRenaming(null)
                    }
                    if (e.key === 'Escape') setRenaming(null)
                  }}
                  onBlur={(e) => {
                    onRename(collection.id, e.target.value)
                    setRenaming(null)
                  }}
                />
              </li>
            )
          }

          return (
            <li
              key={collection.id}
              className="relative"
              onDragOver={(e) => {
                if (!isCollectionDrag(e)) return
                e.preventDefault()
                e.dataTransfer.dropEffect = 'move'
                const rect = e.currentTarget.getBoundingClientRect()
                const side = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
                setInsertAt((current) =>
                  current?.id === collection.id && current.side === side
                    ? current
                    : { id: collection.id, side },
                )
              }}
              onDrop={(e) => {
                if (!isCollectionDrag(e)) return
                e.preventDefault()
                const moved = droppedCollectionId(e)
                const drop = insertAt
                setInsertAt(null)
                setDragging(null)
                if (!moved || !drop) return
                const without = collections.filter((c) => c.id !== moved)
                const anchor = without.findIndex((c) => c.id === drop.id)
                if (anchor === -1) return
                const index = drop.side === 'before' ? anchor : anchor + 1
                onReorder(moved, without[index - 1]?.id ?? null, without[index]?.id ?? null)
              }}
            >
              {insertAt?.id === collection.id && (
                <span
                  aria-hidden
                  className={cn(
                    'absolute inset-x-1 z-10 h-[2px] rounded-full bg-[var(--accent)]',
                    insertAt.side === 'before' ? '-top-px' : '-bottom-px',
                  )}
                />
              )}

              <Row
                icon={
                  <span
                    aria-hidden
                    className="h-2.5 w-2.5 rounded-[1px]"
                    style={{ background: hueColor(collection.hue) }}
                  />
                }
                label={collection.name}
                count={counts.get(target) ?? 0}
                active={selection === target}
                highlighted={over === target}
                dimmed={dragging === collection.id}
                onClick={() => onSelect(target)}
                dropProps={bookDropHandlers(target)}
                dragProps={{
                  draggable: true,
                  onDragStart: (e: React.DragEvent) => {
                    startCollectionDrag(e, collection.id)
                    setDragging(collection.id)
                  },
                  onDragEnd: () => {
                    setDragging(null)
                    setInsertAt(null)
                  },
                }}
                actions={
                  <>
                    <RowAction label={`Rename ${collection.name}`} onClick={() => setRenaming(collection.id)}>
                      <Pencil size={12} strokeWidth={1.7} />
                    </RowAction>
                    <RowAction label={`Delete ${collection.name}`} onClick={() => onDelete(collection)} danger>
                      <Trash2 size={12} strokeWidth={1.7} />
                    </RowAction>
                  </>
                }
              />
            </li>
          )
        })}
      </ul>

      <AnimatePresence>
        {creating && (
          <motion.div
            initial={reduced ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={maybe(micro, reduced)}
            className="overflow-hidden px-0.5 pt-0.5"
          >
            <Input
              ref={inputRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Collection name"
              aria-label="New collection name"
              className="h-8 text-[0.8125rem]"
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitDraft()
                if (e.key === 'Escape') {
                  setDraft('')
                  setCreating(false)
                }
              }}
              onBlur={submitDraft}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {collections.length > 0 && !creating && (
        <button
          onClick={() => setCreating(true)}
          className="mt-0.5 flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[0.75rem] text-ink-faint transition-colors duration-150 hover:bg-[var(--accent-wash)] hover:text-ink-secondary"
        >
          <Plus size={13} strokeWidth={1.8} />
          New collection
        </button>
      )}
    </nav>
  )
}

/* ---------------------------------------------------------------------------
   One row
--------------------------------------------------------------------------- */

function Row({
  icon,
  label,
  count,
  active,
  highlighted,
  dimmed,
  onClick,
  dropProps,
  dragProps,
  actions,
}: {
  icon: React.ReactNode
  label: string
  count: number
  active: boolean
  highlighted?: boolean
  dimmed?: boolean
  onClick: () => void
  dropProps?: Record<string, unknown>
  dragProps?: Record<string, unknown>
  actions?: React.ReactNode
}) {
  return (
    <div className="group/shelf relative" {...dropProps}>
      <button
        onClick={onClick}
        aria-current={active ? 'true' : undefined}
        className={cn(
          'flex w-full items-center gap-2.5 rounded-lg py-1.5 pl-2.5 pr-2 text-left text-[0.8125rem] transition-[background-color,color,box-shadow] duration-150',
          active ? 'bg-[var(--accent-wash)] text-ink' : 'text-ink-secondary hover:bg-[var(--accent-wash)]',
          // The drop highlight is a ring rather than a fill, so it reads as
          // "this will receive it" and not as "this is now selected".
          highlighted && 'ring-2 ring-inset ring-[var(--accent)]',
          dimmed && 'opacity-40',
        )}
        {...dragProps}
      >
        <span className="grid w-4 shrink-0 place-items-center text-ink-muted">{icon}</span>
        <span className={cn('min-w-0 flex-1 truncate', active && 'font-medium text-ink')}>{label}</span>
        <span
          className={cn(
            'shrink-0 text-[0.6875rem] tabular-nums text-ink-faint transition-opacity duration-150',
            actions ? 'group-hover/shelf:opacity-0' : undefined,
          )}
        >
          {count || ''}
        </span>
      </button>

      {actions && (
        <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-0.5 opacity-0 transition-opacity duration-150 focus-within:opacity-100 group-hover/shelf:opacity-100">
          {actions}
        </div>
      )}
    </div>
  )
}

function RowAction({
  label,
  onClick,
  danger,
  children,
}: {
  label: string
  onClick: () => void
  danger?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        'grid h-6 w-6 place-items-center rounded-md transition-colors duration-150 hover:bg-[var(--surface-sunken)]',
        danger ? 'text-ink-faint hover:text-[#a13b3b]' : 'text-ink-faint hover:text-ink',
      )}
    >
      {children}
    </button>
  )
}

/* ---------------------------------------------------------------------------
   Mobile
--------------------------------------------------------------------------- */

/**
 * The same shelves on a phone, as a scrolling row of chips.
 *
 * A rail down the side would take a third of the screen, and a drawer would
 * hide the one control that tells the reader what they are looking at. Drag and
 * drop is not offered here — touch never had it — so filing on a phone happens
 * through the book menu instead, which is why that path exists.
 */
export function CollectionChips({
  collections,
  counts,
  selection,
  onSelect,
}: {
  collections: Collection[]
  counts: Map<ShelfSelection, number>
  selection: ShelfSelection
  onSelect: (selection: ShelfSelection) => void
}) {
  const chips: { key: ShelfSelection; label: string; colour?: string }[] = [
    ...SMART_SHELVES.map((s) => ({ key: s.id as ShelfSelection, label: s.label })),
    ...collections.map((c) => ({
      key: collectionSelection(c.id),
      label: c.name,
      colour: hueColor(c.hue),
    })),
  ]

  return (
    <div
      role="tablist"
      aria-label="Shelves"
      className="-mx-6 flex gap-2 overflow-x-auto px-6 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {chips.map(({ key, label, colour }) => {
        const active = selection === key
        const count = counts.get(key) ?? 0
        return (
          <button
            key={key}
            role="tab"
            aria-selected={active}
            onClick={() => onSelect(key)}
            className={cn(
              'flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[0.75rem] transition-colors duration-150',
              active
                ? 'border-[var(--accent)] bg-[var(--accent-wash)] font-medium text-ink'
                : 'border-[var(--rule)] text-ink-muted',
            )}
          >
            {colour && (
              <span aria-hidden className="h-2 w-2 rounded-[1px]" style={{ background: colour }} />
            )}
            {label}
            {count > 0 && <span className="tabular-nums text-ink-faint">{count}</span>}
          </button>
        )
      })}
    </div>
  )
}
