import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'motion/react'
import { useObjectUrl } from '@/hooks/useObjectUrl'
import { clothFor } from '@/lib/covers'
import type { BookSummary } from '@/types'

/** Where on screen the book was when it was picked up. */
export interface OpenOrigin {
  book: BookSummary
  rect: { top: number; left: number; width: number; height: number }
}

/**
 * Finds the cover of a book as it is currently drawn.
 *
 * Every surface that shows a book stamps `data-book-cover` on the element the
 * reader actually sees — the cover on a grid card, the spine on the shelf, the
 * thumbnail in a list row — so none of them has to know that a transition
 * exists or hold a ref it has no other use for.
 *
 * `from` is the control that was activated, and it matters: the same book can
 * be on screen twice at once, in the Continue card at the top and again in the
 * grid below. Searching the document would find whichever came first in the
 * DOM, so clicking the grid card would send the book flying up from a cover
 * two hundred pixels away. Looking inside the control that was actually
 * clicked finds *that* copy.
 */
export function coverRect(bookId: string, from?: HTMLElement | null): OpenOrigin['rect'] | null {
  const escape = (value: string) =>
    typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(value) : value.replace(/"/g, '\\"')

  const element =
    from?.querySelector<HTMLElement>('[data-book-cover]') ??
    (from?.matches('[data-book-cover]') ? from : null) ??
    // No control was passed, or it contained no cover of its own: fall back to
    // wherever this book is drawn. Better a transition from the wrong copy
    // than none at all.
    document.querySelector<HTMLElement>(`[data-book-cover="${escape(bookId)}"]`)

  if (!element) return null
  const rect = element.getBoundingClientRect()
  if (rect.width < 4 || rect.height < 4) return null
  return { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
}

/** Total length of the sequence. The navigation happens on the last frame. */
const DURATION = 0.62

/**
 * Picking a book up and opening it (spec §38).
 *
 * Three beats, and they are the three the brief asks for: the book lifts off
 * the shelf, the cover swings open on its spine, and what is underneath fills
 * the screen. It starts from exactly where the book was sitting, which is the
 * detail that makes it read as *this* book being opened rather than as a page
 * transition that happens to involve a book.
 *
 * The cover swings to −105° rather than −180°. Past about −120° a flat plane
 * lit from one side turns into a black edge and the shot dies; stopping short
 * keeps the board catching light all the way through, and by then the paper
 * beneath has taken over the frame anyway.
 *
 * Nothing here is on the critical path. The route change fires when the
 * sequence ends, so if this component never mounted the app would behave
 * exactly as it did before — which is what the switch that disables it does.
 */
export function BookOpenTransition({ origin, onDone }: { origin: OpenOrigin; onDone: () => void }) {
  const { book, rect } = origin
  const url = useObjectUrl(book.cover)
  const cloth = clothFor(book.title + book.author)

  // Measured once. A viewport that changed mid-sequence would be a device
  // rotating during a six-hundred-millisecond animation, and re-reading it on
  // every frame is a layout thrash for a case that does not happen.
  const [viewport] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }))

  // The book grows to a comfortable reading height rather than to the whole
  // screen: a cover scaled to fill a desktop window is a wall, not a book.
  const targetHeight = Math.min(viewport.height * 0.72, 640)
  const targetWidth = targetHeight * (rect.width / rect.height)
  const targetLeft = viewport.width / 2 - targetWidth / 2
  const targetTop = viewport.height / 2 - targetHeight / 2

  useEffect(() => {
    const timer = window.setTimeout(onDone, DURATION * 1000)
    return () => window.clearTimeout(timer)
  }, [onDone])

  return createPortal(
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-[95]"
      style={{ perspective: 1600 }}
    >
      {/* The room dims as the book comes up out of it, then goes to the
          reader's own ground colour so the handover is not a cut. */}
      <motion.div
        className="absolute inset-0 bg-[var(--ground)]"
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, 0.55, 1] }}
        transition={{ duration: DURATION, times: [0, 0.45, 1], ease: [0.4, 0, 0.2, 1] }}
      />

      <motion.div
        className="absolute"
        style={{ transformStyle: 'preserve-3d' }}
        initial={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }}
        animate={{
          // Beat one is the lift: it rises off the shelf and stays put for a
          // moment before it travels. Skipping that makes the whole thing read
          // as a slide, which is the one thing a book does not do.
          top: [rect.top, rect.top - 14, targetTop],
          left: [rect.left, rect.left, targetLeft],
          width: [rect.width, rect.width, targetWidth],
          height: [rect.height, rect.height, targetHeight],
        }}
        transition={{ duration: DURATION, times: [0, 0.26, 1], ease: [0.22, 1, 0.36, 1] }}
      >
        {/* The first page, revealed as the board comes off it. */}
        <div
          className="absolute inset-0 rounded-[2px]"
          style={{
            background: 'var(--paper, #fdfaf4)',
            boxShadow: 'inset 6px 0 12px rgb(0 0 0 / 0.13)',
          }}
        />

        {/* The board, hinged at the spine. */}
        <motion.div
          className="absolute inset-0 overflow-hidden rounded-[2px_4px_4px_2px]"
          style={{ transformOrigin: 'left center', transformStyle: 'preserve-3d', backfaceVisibility: 'hidden' }}
          initial={{ rotateY: 0 }}
          animate={{ rotateY: [0, 0, -105] }}
          transition={{ duration: DURATION, times: [0, 0.3, 1], ease: [0.32, 0, 0.2, 1] }}
        >
          {url ? (
            <img src={url} alt="" className="h-full w-full object-cover" draggable={false} />
          ) : (
            <div
              className="grain flex h-full w-full items-center justify-center px-[11%] text-center"
              style={{ background: `linear-gradient(158deg, ${cloth.base} 0%, ${cloth.deep} 100%)` }}
            >
              <span
                className="font-display leading-[1.12]"
                style={{ color: cloth.foil, fontSize: `clamp(0.7rem, ${targetWidth * 0.11}px, 1.6rem)` }}
              >
                {book.title}
              </span>
            </div>
          )}

          {/* The crease at the binding edge, which is what sells the hinge. */}
          <div
            className="pointer-events-none absolute inset-y-0 left-0 w-[11%]"
            style={{
              background:
                'linear-gradient(to right, rgb(0 0 0 / 0.32) 0%, rgb(0 0 0 / 0.12) 26%, rgb(0 0 0 / 0) 62%)',
            }}
          />
        </motion.div>

        {/* Contact shadow: it spreads and softens as the book leaves the shelf,
            the same way the shelf card's does on hover. */}
        <motion.div
          className="absolute inset-x-[6%] -bottom-2 h-3 rounded-[50%]"
          style={{ background: 'rgb(var(--shadow-color) / 0.3)' }}
          initial={{ filter: 'blur(5px)', opacity: 0.85, scaleX: 1 }}
          animate={{ filter: 'blur(14px)', opacity: 0, scaleX: 1.3 }}
          transition={{ duration: DURATION, ease: 'easeOut' }}
        />
      </motion.div>
    </div>,
    document.body,
  )
}
