import { memo, useRef, useState } from 'react'
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react'
import { Check, MoreHorizontal } from 'lucide-react'
import { BookCover } from './BookCover'
import { ShelfLedge } from './ShelfLedge'
import { ProgressRule } from './ProgressRule'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { lift, maybe, parallax } from '@/lib/motion'
import { spineThickness } from '@/lib/covers'
import { startBookDrag } from '@/lib/dnd'
import type { BookSummary } from '@/types'

interface BookCardProps {
  book: BookSummary
  onOpen: (id: string, from?: HTMLElement) => void
  onMenu: (id: string, anchor: HTMLElement) => void
}

/**
 * A book on the shelf.
 *
 * On hover it lifts off the surface and tilts very slightly toward the cursor
 * — the tilt is what sells it as an object rather than an image. Rotation is
 * kept under 4° in each axis; past that it stops reading as "picked up" and
 * starts reading as a CSS demo.
 */
export const BookCard = memo(function BookCard({ book, onOpen, onMenu }: BookCardProps) {
  const reduced = useReducedMotion()
  const ref = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLButtonElement>(null)
  const [hovered, setHovered] = useState(false)

  const px = useMotionValue(0)
  const py = useMotionValue(0)
  const rotateY = useSpring(useTransform(px, [-0.5, 0.5], [-3.5, 3.5]), parallax as never)
  const rotateX = useSpring(useTransform(py, [-0.5, 0.5], [2.5, -2.5]), parallax as never)

  function handlePointerMove(e: React.PointerEvent) {
    if (reduced) return
    const rect = ref.current?.getBoundingClientRect()
    if (!rect) return
    px.set((e.clientX - rect.left) / rect.width - 0.5)
    py.set((e.clientY - rect.top) / rect.height - 0.5)
  }

  function handlePointerLeave() {
    setHovered(false)
    px.set(0)
    py.set(0)
  }

  // A thick book sits on a wider footprint than a thin one, so its shadow
  // reaches further. Small, but it is what stops every book on the shelf from
  // reading as the same object with a different picture on it.
  const thickness = spineThickness(book.pageCount)

  const started = book.progress > 0
  const pct = Math.round(book.progress * 100)

  return (
    // The drag source is this wrapper rather than the card inside it: `motion`
    // claims `onDragStart` for its own pointer gesture, and a book needs the
    // browser's native drag to be dropped onto a shelf in the rail.
    <div
      className="group/book"
      style={{ perspective: 1200 }}
      draggable
      onDragStart={(e) => startBookDrag(e, book.id)}
    >
      <motion.div
        ref={ref}
        role="button"
        tabIndex={0}
        aria-label={`${book.title} by ${book.author || 'Unknown author'}`}
        onPointerMove={handlePointerMove}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={handlePointerLeave}
        onClick={(e) => onOpen(book.id, e.currentTarget)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onOpen(book.id, e.currentTarget)
          }
        }}
        className="relative cursor-pointer rounded-[2px_4px_4px_2px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-4 focus-visible:ring-offset-[var(--ground)]"
        style={{ transformStyle: 'preserve-3d', rotateX: reduced ? 0 : rotateX, rotateY: reduced ? 0 : rotateY }}
        animate={{ y: hovered && !reduced ? -8 : 0 }}
        transition={maybe(lift, reduced)}
      >
        <BookCover
          bookId={book.id}
          title={book.title}
          author={book.author}
          cover={book.cover}
          pageCount={book.pageCount}
          className="w-full"
        />

        {/* Contact shadow, cast onto the shelf. It softens and spreads as the
            book lifts, which is what makes the lift legible. */}
        <motion.div
          aria-hidden
          className="pointer-events-none absolute -bottom-[3px] h-2.5 rounded-[50%]"
          style={{
            background: 'rgb(var(--shadow-color) / 0.34)',
            left: '4%',
            right: `calc(4% - ${(thickness * 0.55).toFixed(2)}%)`,
          }}
          animate={{
            filter: hovered && !reduced ? 'blur(9px)' : 'blur(4px)',
            opacity: hovered && !reduced ? 0.6 : 0.9,
            scaleX: hovered && !reduced ? 1.06 : 1,
            y: hovered && !reduced ? 5 : 0,
          }}
          transition={maybe(lift, reduced)}
        />

        {/* Finished, said with a mark on the cover rather than a badge over it.
            Small enough to ignore, present enough to scan a shelf for. */}
        {book.finishedAt !== null && (
          <span
            aria-label="Finished"
            title="Finished"
            className="absolute left-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-[rgb(var(--shadow-color)/0.42)] text-white/90 backdrop-blur-sm"
          >
            <Check size={13} strokeWidth={2.4} />
          </span>
        )}

        <button
          ref={menuRef}
          aria-label={`Options for ${book.title}`}
          onClick={(e) => {
            e.stopPropagation()
            if (menuRef.current) onMenu(book.id, menuRef.current)
          }}
          className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-[rgb(var(--shadow-color)/0.42)] text-white/85 opacity-0 backdrop-blur-sm transition-opacity duration-150 hover:bg-[rgb(var(--shadow-color)/0.6)] focus-visible:opacity-100 group-hover/book:opacity-100"
        >
          <MoreHorizontal size={15} strokeWidth={1.8} />
        </button>
      </motion.div>

      <ShelfLedge />

      <div className="mt-3 px-0.5">
        <h3 className="truncate font-ui text-[0.8125rem] font-medium leading-snug text-ink">{book.title}</h3>
        <p className="mt-0.5 truncate text-[0.75rem] text-ink-muted">{book.author || 'Unknown author'}</p>

        {started ? (
          <div className="mt-2">
            <ProgressRule progress={book.progress} />
            <p className="mt-1.5 text-[0.6875rem] tabular-nums text-ink-faint">
              {pct}% · page {book.currentPage} of {book.pageCount}
            </p>
          </div>
        ) : (
          <p className="mt-2 text-[0.6875rem] tabular-nums text-ink-faint">{book.pageCount} pages</p>
        )}
      </div>
    </div>
  )
})
