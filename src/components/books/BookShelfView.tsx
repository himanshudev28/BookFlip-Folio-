import { memo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useAdvancedMotion } from '@/hooks/useAdvancedMotion'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { clothFor } from '@/lib/covers'
import { droppedBookId, isBookDrag, startBookDrag } from '@/lib/dnd'
import type { BookSummary } from '@/types'

/* ---------------------------------------------------------------------------
   Shelf geometry

   One number governs the whole view: the pitch of a shelf row. The planks are
   painted as a repeating background on the container rather than as elements
   between rows, because a wrapped flex layout has no row to hang an element on
   — the browser knows where the rows are and will not say. A repeating
   gradient at the same pitch as the items draws a plank under every row, at any
   width, with no measurement and no resize handler.
--------------------------------------------------------------------------- */

/** Tallest a book stands. */
const BOOK_ZONE = 208
/** Plank plus the air above the next row's books. */
const ROW = 252

/** Deterministic 0–1 from a string, so a book is always the same height. */
function hash01(seed: string): number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 1000) / 1000
}

/**
 * Spine width from the page count.
 *
 * The same logarithmic feel as `spineThickness`, but in pixels rather than a
 * percentage of a cover, because here the spine *is* the book and there is no
 * cover to be a fraction of. A pamphlet is 22px, a nine-hundred-page reference
 * is 58 — wide enough apart that a shelf reads as a collection of different
 * objects at a glance, which is the entire reason to stand books up.
 */
export function spineWidth(pageCount: number): number {
  const t = (Math.log10(Math.max(pageCount || 120, 12)) - 1.3) / 1.9
  return Math.round(22 + Math.min(1, Math.max(0, t)) * 36)
}

/** Height varies by book, the way it does on any real shelf. */
function spineHeight(book: BookSummary): number {
  return Math.round(BOOK_ZONE * (0.76 + hash01(book.title + book.author) * 0.24))
}

/* ---------------------------------------------------------------------------
   One book, stood up
--------------------------------------------------------------------------- */

interface SpineProps {
  book: BookSummary
  onOpen: (id: string, from?: HTMLElement) => void
  onMenu: (id: string, anchor: HTMLElement) => void
  draggable: boolean
  /** Where a dragged book would land relative to this one, if anywhere. */
  insertion: 'before' | 'after' | null
  onDragStart: (id: string) => void
  onDragEnd: () => void
  onDragOverSpine: (id: string, side: 'before' | 'after') => void
  onDropOnSpine: (event: React.DragEvent) => void
  dimmed: boolean
  advanced: boolean
}

const Spine = memo(function Spine({
  book,
  onOpen,
  onMenu,
  draggable,
  insertion,
  onDragStart,
  onDragEnd,
  onDragOverSpine,
  onDropOnSpine,
  dimmed,
  advanced,
}: SpineProps) {
  const reduced = useReducedMotion()
  const [hovered, setHovered] = useState(false)

  const cloth = clothFor(book.title + book.author)
  const width = spineWidth(book.pageCount)
  const height = spineHeight(book)
  const started = book.progress > 0 && book.finishedAt === null

  // A title only fits down a spine if the spine is tall enough for it; past
  // that it is truncated, exactly as a real spine truncates a long title.
  const label = `${book.title}${book.author ? ` — ${book.author}` : ''}`

  return (
    <motion.li
      layout={!reduced}
      // Removing a book from a shelf of standing books is the one place the
      // brief's "slides out, and the shelf closes the gap" is literal: it is
      // drawn out sideways and tips as it goes, and the books either side
      // close up behind it. `layout` does the closing, and it stays on even
      // with the set pieces off — a row that jumps shut is not a flourish
      // anyone asked to be spared.
      initial={reduced ? false : { opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      exit={
        reduced
          ? { opacity: 0 }
          : advanced
            ? { opacity: 0, x: -18, y: -26, rotate: -14, transition: { duration: 0.32, ease: [0.4, 0, 0.7, 0.2] } }
            : { opacity: 0, transition: { duration: 0.14 } }
      }
      transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 380, damping: 34 }}
      className="relative flex shrink-0 items-end"
      style={{ height: ROW, paddingBottom: ROW - BOOK_ZONE }}
      onDragOver={(e) => {
        if (!isBookDrag(e)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        const rect = e.currentTarget.getBoundingClientRect()
        onDragOverSpine(book.id, e.clientX < rect.left + rect.width / 2 ? 'before' : 'after')
      }}
      onDrop={onDropOnSpine}
    >
      {/* Where the dragged book would go: a gap opening in the row. */}
      {insertion && (
        <motion.span
          layoutId="shelf-insertion"
          className="absolute bottom-[44px] z-20 w-[3px] rounded-full bg-[var(--accent)]"
          style={{ height: BOOK_ZONE - 40, [insertion === 'before' ? 'left' : 'right']: -3 }}
          transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 600, damping: 44 }}
        />
      )}

      {/* A plain button, not a `motion.button`: motion claims `onDragStart` and
          `onDragEnd` for its own pointer-drag gesture, and this element needs
          the browser's native drag events to be the drag source. The lift is a
          CSS transition instead, which is all it ever needed. */}
      <button
        draggable={draggable}
        onDragStart={(e) => {
          startBookDrag(e, book.id)
          onDragStart(book.id)
        }}
        onDragEnd={onDragEnd}
        onClick={(e) => onOpen(book.id, e.currentTarget)}
        onContextMenu={(e) => {
          // A shelf has no room for a hover menu button on a 24px spine, so the
          // spine itself is the trigger — right-click on desktop, long-press on
          // touch, both of which arrive here.
          e.preventDefault()
          onMenu(book.id, e.currentTarget)
        }}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        data-book-cover={book.id}
        title={label}
        aria-label={label}
        className="grain relative cursor-pointer overflow-visible rounded-[1px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ground)]"
        style={{
          width,
          height,
          transformOrigin: 'bottom center',
          background: `linear-gradient(100deg, ${cloth.deep} 0%, ${cloth.base} 26%, ${cloth.base} 68%, ${cloth.deep} 100%)`,
          boxShadow: 'inset -2px 0 4px rgb(0 0 0 / 0.3), inset 2px 0 2px rgb(255 255 255 / 0.07)',
          opacity: dimmed ? 0.35 : 1,
          // Tipped out with a fingertip and lifted clear of its neighbours —
          // the gesture you actually make to take a book off a shelf.
          transform: hovered && !reduced ? 'translateY(-14px) rotate(-3.5deg)' : 'none',
          transition: reduced ? 'none' : 'transform 260ms var(--ease-paper), opacity 150ms linear',
          zIndex: hovered ? 10 : undefined,
        }}
      >
        {/* Head and tail bands, in foil, the way a cloth spine is finished. */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-[14%] top-[7px] h-px"
          style={{ background: `${cloth.foil}55` }}
        />
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-[14%] bottom-[7px] h-px"
          style={{ background: `${cloth.foil}55` }}
        />

        {/* The title, running down the spine. */}
        <span
          className="absolute inset-x-0 top-[16px] bottom-[16px] flex items-center justify-center overflow-hidden px-px text-center"
          style={{ writingMode: 'vertical-rl' }}
        >
          <span
            className="max-h-full overflow-hidden font-display leading-none tracking-[0.01em]"
            style={{ color: cloth.foil, fontSize: Math.max(9, Math.min(13, width * 0.32)) }}
          >
            {book.title}
          </span>
        </span>

        {/* A reading ribbon, hanging from the head of a book in progress. */}
        {started && (
          <span
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-[-11px] w-[3px] -translate-x-1/2 rounded-t-[1px]"
            style={{ height: 15, background: 'var(--accent)' }}
          />
        )}

        {/* Finished books carry a foil dot at the tail. Quiet, and it means the
            shelf can be read for what is done without any labels on it. */}
        {book.finishedAt !== null && (
          <span
            aria-hidden
            className="pointer-events-none absolute bottom-[13px] left-1/2 h-[3px] w-[3px] -translate-x-1/2 rounded-full"
            style={{ background: cloth.foil, opacity: 0.9 }}
          />
        )}
      </button>
    </motion.li>
  )
})

/* ---------------------------------------------------------------------------
   The shelf
--------------------------------------------------------------------------- */

interface ShelfProps {
  books: BookSummary[]
  onOpen: (id: string, from?: HTMLElement) => void
  onMenu: (id: string, anchor: HTMLElement) => void
  /**
   * Places `id` between two books. Absent when the current order is not one a
   * drag can change — see `LibrarySort`.
   */
  onReorder?: (id: string, before: string | null, after: string | null) => void
}

export function BookShelfView({ books, onOpen, onMenu, onReorder }: ShelfProps) {
  const advanced = useAdvancedMotion()
  const [dragging, setDragging] = useState<string | null>(null)
  const [target, setTarget] = useState<{ id: string; side: 'before' | 'after' } | null>(null)

  const reorderable = Boolean(onReorder)

  function handleDrop(event: React.DragEvent) {
    if (!isBookDrag(event) || !onReorder) return
    event.preventDefault()
    // The drop is fully handled here; anything above must not see it again.
    event.stopPropagation()
    const id = droppedBookId(event)
    const drop = target
    setTarget(null)
    setDragging(null)
    if (!id || !drop) return

    // The neighbours of the gap, with the book being moved taken out of the
    // row first: dropping a book just to the right of itself is not a move,
    // and computing the gap without removing it would place it next to itself.
    const without = books.filter((b) => b.id !== id)
    const anchor = without.findIndex((b) => b.id === drop.id)
    if (anchor === -1) return
    const index = drop.side === 'before' ? anchor : anchor + 1
    onReorder(id, without[index - 1]?.id ?? null, without[index]?.id ?? null)
  }

  return (
    <ul
      className="relative flex flex-wrap items-end gap-x-[3px]"
      onDragLeave={(e) => {
        // Only when the pointer has actually left the shelf, not when it has
        // crossed from one spine to the next inside it.
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setTarget(null)
      }}
      style={{
        // The planks. One gradient, repeated at the row pitch — see the note at
        // the top of this file.
        backgroundImage: [
          `linear-gradient(to bottom,`,
          `transparent 0px, transparent ${BOOK_ZONE}px,`,
          `var(--rule-strong) ${BOOK_ZONE}px, var(--rule-strong) ${BOOK_ZONE + 1}px,`,
          `rgb(var(--shadow-color) / 0.09) ${BOOK_ZONE + 1}px, rgb(var(--shadow-color) / 0.02) ${BOOK_ZONE + 7}px,`,
          `transparent ${BOOK_ZONE + 18}px, transparent ${ROW}px)`,
        ].join(' '),
        backgroundSize: `100% ${ROW}px`,
        backgroundRepeat: 'repeat-y',
      }}
    >
      <AnimatePresence initial={false} mode="popLayout">
        {books.map((book) => (
          <Spine
            key={book.id}
            book={book}
            onOpen={onOpen}
            onMenu={onMenu}
            draggable
            dimmed={dragging === book.id}
            insertion={target?.id === book.id ? target.side : null}
            onDragStart={setDragging}
            onDragEnd={() => {
              setDragging(null)
              setTarget(null)
            }}
            onDragOverSpine={(id, side) => {
              if (!reorderable) return
              setTarget((current) =>
                current?.id === id && current.side === side ? current : { id, side },
              )
            }}
            onDropOnSpine={handleDrop}
            advanced={advanced}
          />
        ))}
      </AnimatePresence>
    </ul>
  )
}
