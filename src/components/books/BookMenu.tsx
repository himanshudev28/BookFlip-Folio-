import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'motion/react'
import { BookOpen, Check, FolderPlus, Pencil, RotateCcw, Trash2 } from 'lucide-react'

export interface MenuAnchor {
  bookId: string
  element: HTMLElement
}

export interface BookMenuActions {
  onOpen: (id: string) => void
  onEdit: (id: string) => void
  onDelete: (id: string) => void
  onFile: (id: string) => void
  onToggleFinished: (id: string) => void
  /** Present only while a collection is the shelf being viewed. */
  onRemoveFromCollection?: (id: string) => void
  /** Name of that collection, for the label. */
  collectionName?: string
  finished: boolean
}

/**
 * Overflow menu for a book. Positioned against its trigger and flipped when it
 * would run off the bottom of the viewport — a shelf item near the fold is the
 * common case, not the edge case.
 */
export function BookMenu({
  anchor,
  onClose,
  onOpen,
  onEdit,
  onDelete,
  onFile,
  onToggleFinished,
  onRemoveFromCollection,
  collectionName,
  finished,
}: { anchor: MenuAnchor; onClose: () => void } & BookMenuActions) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)

  useLayoutEffect(() => {
    const rect = anchor.element.getBoundingClientRect()
    const menuHeight = ref.current?.offsetHeight ?? 224
    const menuWidth = ref.current?.offsetWidth ?? 168
    const spaceBelow = window.innerHeight - rect.bottom
    const top = spaceBelow < menuHeight + 12 ? rect.top - menuHeight - 6 : rect.bottom + 6
    const left = Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12)
    setPos({ top, left: Math.max(12, left) })
  }, [anchor])

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    // `capture` so the shelf card's own click handler never fires first.
    document.addEventListener('mousedown', onDown, true)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onClose, true)
    return () => {
      document.removeEventListener('mousedown', onDown, true)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onClose, true)
    }
  }, [onClose])

  const items = [
    { label: 'Open', icon: BookOpen, run: () => onOpen(anchor.bookId) },
    {
      // The only way to file a book on a touch screen, where there is no drag.
      label: 'Add to collection…',
      icon: FolderPlus,
      run: () => onFile(anchor.bookId),
    },
    ...(onRemoveFromCollection && collectionName
      ? [
          {
            label: `Remove from ${collectionName}`,
            icon: FolderPlus,
            run: () => onRemoveFromCollection(anchor.bookId),
          },
        ]
      : []),
    {
      label: finished ? 'Mark as unread' : 'Mark as finished',
      icon: finished ? RotateCcw : Check,
      run: () => onToggleFinished(anchor.bookId),
    },
    { label: 'Edit details', icon: Pencil, run: () => onEdit(anchor.bookId) },
    { label: 'Remove', icon: Trash2, run: () => onDelete(anchor.bookId), danger: true },
  ]

  return createPortal(
    <motion.div
      ref={ref}
      role="menu"
      initial={{ opacity: 0, scale: 0.96, y: -3 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.13, ease: [0.22, 1, 0.36, 1] }}
      className="fixed z-[80] min-w-[168px] overflow-hidden rounded-xl border border-[var(--rule)] bg-[var(--surface-raised)] p-1 shadow-[var(--shadow-raised)]"
      style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, visibility: pos ? 'visible' : 'hidden' }}
    >
      {items.map(({ label, icon: Icon, run, danger }) => (
        <button
          key={label}
          role="menuitem"
          onClick={() => {
            run()
            onClose()
          }}
          className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[0.8125rem] transition-colors duration-100 hover:bg-[var(--accent-wash)] ${
            danger ? 'text-[#a13b3b] dark:text-[#d08585]' : 'text-ink-secondary hover:text-ink'
          }`}
        >
          <Icon size={15} strokeWidth={1.6} />
          {label}
        </button>
      ))}
    </motion.div>,
    document.body,
  )
}
