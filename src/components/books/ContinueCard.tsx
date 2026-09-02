import { useRef, useState } from 'react'
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react'
import { ArrowRight } from 'lucide-react'
import { BookCover } from './BookCover'
import { ProgressRule } from './ProgressRule'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { lift, maybe, parallax } from '@/lib/motion'
import type { BookSummary } from '@/types'

/**
 * How long ago, in the words someone would actually use.
 *
 * Shared with the rail below it — but deliberately reading a little warmer
 * here, because this line is a sentence rather than a stat.
 */
function since(ts: number | null): string {
  if (!ts) return ''
  const mins = Math.round((Date.now() - ts) / 60000)
  if (mins < 2) return 'just now'
  if (mins < 60) return `${mins} minutes ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return hours === 1 ? 'an hour ago' : `${hours} hours ago`
  const days = Math.round(hours / 24)
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days} days ago`
  if (days < 14) return 'last week'
  if (days < 60) return `${Math.round(days / 7)} weeks ago`
  return `on ${new Date(ts).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}`
}

/**
 * The one book you are most likely to have come here for.
 *
 * Everything about it is oversized on purpose. A reader with a book on the go
 * opens this app to keep reading it, and making that a small tile in a rail of
 * equals costs them a decision they did not need to make. The rail is still
 * there underneath for the second and third book; this is the first.
 *
 * The page number is stated plainly — "Page 214 · 67%" — because that is what
 * the reader is checking: not how far through they are as a fraction, but
 * whether this is really the place they stopped.
 */
export function ContinueCard({
  book,
  onOpen,
}: {
  book: BookSummary
  onOpen: (id: string, from?: HTMLElement) => void
}) {
  const reduced = useReducedMotion()
  const ref = useRef<HTMLButtonElement>(null)
  const [hovered, setHovered] = useState(false)

  // The same cursor tilt the shelf cards have, at half the amplitude — this
  // book is much larger, and the same degrees on a bigger object reads as a
  // wobble rather than as weight.
  const px = useMotionValue(0)
  const py = useMotionValue(0)
  const rotateY = useSpring(useTransform(px, [-0.5, 0.5], [-2, 2]), parallax as never)
  const rotateX = useSpring(useTransform(py, [-0.5, 0.5], [1.5, -1.5]), parallax as never)

  function onPointerMove(e: React.PointerEvent) {
    if (reduced) return
    const rect = ref.current?.getBoundingClientRect()
    if (!rect) return
    px.set((e.clientX - rect.left) / rect.width - 0.5)
    py.set((e.clientY - rect.top) / rect.height - 0.5)
  }

  const pct = Math.round(book.progress * 100)

  return (
    <motion.button
      ref={ref}
      onClick={(e) => onOpen(book.id, e.currentTarget)}
      onPointerMove={onPointerMove}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => {
        setHovered(false)
        px.set(0)
        py.set(0)
      }}
      whileTap={reduced ? undefined : { scale: 0.995 }}
      className="group grain relative flex w-full items-center gap-5 overflow-hidden rounded-2xl border border-[var(--rule)] bg-[var(--surface)] p-5 text-left transition-colors duration-200 hover:border-[var(--rule-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ground)] md:gap-7 md:p-7"
      style={{ perspective: 1200 }}
    >
      {/* A wash of the shelf's own colour, warming the corner the book sits in. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-70"
        style={{
          background:
            'radial-gradient(120% 140% at 0% 50%, var(--accent-wash) 0%, transparent 62%)',
        }}
      />

      <motion.div
        className="relative w-[86px] shrink-0 md:w-[112px]"
        style={{ transformStyle: 'preserve-3d', rotateX: reduced ? 0 : rotateX, rotateY: reduced ? 0 : rotateY }}
        animate={{ y: hovered && !reduced ? -6 : 0 }}
        transition={maybe(lift, reduced)}
      >
        <BookCover
          bookId={book.id}
          title={book.title}
          author={book.author}
          cover={book.cover}
          pageCount={book.pageCount}
          className="w-full shadow-[var(--shadow-book)]"
        />
      </motion.div>

      <div className="relative min-w-0 flex-1">
        <p className="font-ui text-[0.625rem] font-medium uppercase tracking-[0.15em] text-ink-muted">
          Continue reading
        </p>

        <h2 className="mt-2 truncate font-display text-[1.5rem] leading-tight tracking-[-0.01em] text-ink md:text-[2rem]">
          {book.title}
        </h2>
        <p className="mt-0.5 truncate text-[0.8125rem] text-ink-muted">
          {book.author || 'Unknown author'}
        </p>

        <ProgressRule progress={book.progress} className="mt-4 max-w-[420px]" />

        <p className="mt-2 text-[0.75rem] text-ink-secondary">
          <span className="tabular-nums">
            Page {book.currentPage} · {pct}%
          </span>
          {book.lastOpenedAt && (
            <>
              <span className="mx-2 text-[var(--rule-strong)]">·</span>
              <span className="text-ink-muted">read {since(book.lastOpenedAt)}</span>
            </>
          )}
        </p>
      </div>

      {/* Not a nested <button> — the whole card is the control, and this is the
          part of it that says so. */}
      <span className="relative hidden shrink-0 items-center gap-2 self-end rounded-full bg-[var(--accent)] px-5 py-2.5 text-[0.875rem] font-medium text-[var(--accent-ink)] shadow-[0_1px_2px_rgb(var(--shadow-color)/0.25)] transition-colors duration-150 group-hover:bg-[var(--accent-hover)] sm:inline-flex">
        Continue
        <motion.span animate={{ x: hovered && !reduced ? 3 : 0 }} transition={maybe(lift, reduced)}>
          <ArrowRight size={16} strokeWidth={2} />
        </motion.span>
      </span>
    </motion.button>
  )
}
