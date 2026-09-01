import { AnimatePresence, motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/useReducedMotion'

/**
 * The ribbon marking a bookmarked page.
 *
 * A bound book does not tell you a page is marked by changing a symbol in a
 * toolbar — it hangs a length of ribbon out of itself, and you can see it with
 * the book shut. That is the whole idea here: the state lives on the object,
 * not in the chrome.
 *
 * It falls from *behind* the head of the book rather than starting at its top
 * edge, because a ribbon is sewn into the binding: the length you can see is
 * the length that has been let out. Growing it downward from behind the block
 * is what makes it read as being pulled from inside, and it is why the
 * animation is on height rather than on opacity.
 *
 * The end is cut to a swallowtail, the way bookmark ribbons actually are, so
 * even at fourteen pixels wide the silhouette is recognisable.
 */
export function BookmarkRibbon({
  show,
  pageWidth,
  pageHeight,
}: {
  show: boolean
  pageWidth: number
  pageHeight: number
}) {
  const reduced = useReducedMotion()

  // Near the fore edge of the right-hand page — where a hand reaches, and
  // clear of the gutter, where a real ribbon would disappear into the fold.
  // Measured from the right edge of the whole book, so it lands in the same
  // place on a single page as it does on a spread.
  const width = Math.max(9, Math.min(16, pageWidth * 0.052))
  const right = pageWidth * 0.13
  const length = Math.max(48, pageHeight * 0.21)

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          aria-hidden
          initial={reduced ? { opacity: 0 } : { height: 0 }}
          animate={reduced ? { opacity: 1 } : { height: length }}
          exit={reduced ? { opacity: 0 } : { height: 0 }}
          transition={
            reduced
              ? { duration: 0.12 }
              : // Overshoots very slightly and settles, the way a weighted
                // strip of fabric does when it is let go.
                { type: 'spring', stiffness: 320, damping: 26, mass: 0.7 }
          }
          style={{
            position: 'absolute',
            top: 0,
            right,
            width,
            // Above the static pages, below the gutter shadow (15) and the
            // turning sheet (20): a page turning over a marked one passes in
            // front of the ribbon, exactly as it would in a real book.
            zIndex: 10,
            overflow: 'hidden',
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              width: '100%',
              // Fixed, not 100%: the parent's height is what animates, and a
              // child that tracked it would stretch the ribbon rather than
              // reveal it. At a fixed length it slides out from behind the head
              // of the book, and the notched end only appears once it is fully
              // let out — which is what the fabric actually does.
              height: length,
              // Woven silk: darker at the edges where it curves away from the
              // light, with one bright thread down the middle.
              background:
                'linear-gradient(to right, #5d1f27 0%, #8d3340 26%, #a8434f 46%, #7c2b36 72%, #4e1a21 100%)',
              boxShadow: '0 2px 6px rgb(var(--shadow-color) / 0.4)',
              // The swallowtail. A notch cut into the hanging end.
              clipPath: 'polygon(0 0, 100% 0, 100% 100%, 50% calc(100% - 7px), 0 100%)',
            }}
          />
        </motion.div>
      )}
    </AnimatePresence>
  )
}
