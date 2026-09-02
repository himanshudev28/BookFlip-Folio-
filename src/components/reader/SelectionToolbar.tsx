import { useState } from 'react'
import { motion } from 'motion/react'
import { Check, Copy, NotebookPen, StickyNote } from 'lucide-react'
import { HIGHLIGHT_SWATCH } from '@/lib/highlights/anchor'
import type { HighlightColor } from '@/types'
import type { ActiveSelection } from '@/hooks/useTextSelection'

const COLORS: HighlightColor[] = ['yellow', 'green', 'blue', 'pink']

/**
 * The contextual toolbar that appears over a selection (spec §14).
 *
 * Positioned above the selection and clamped to the viewport, because a
 * selection near the top of the page would otherwise put the toolbar
 * off-screen exactly when it is needed.
 */
export function SelectionToolbar({
  selection,
  onHighlight,
  onNote,
  onKeep,
  onCopy,
}: {
  selection: ActiveSelection
  onHighlight: (color: HighlightColor) => void
  onNote: () => void
  /** Take the passage out to My Notes as an idea of its own. */
  onKeep: () => void
  onCopy: () => void
}) {
  const [copied, setCopied] = useState(false)

  const TOOLBAR_WIDTH = 272
  const left = Math.min(Math.max(selection.x, TOOLBAR_WIDTH / 2 + 12), window.innerWidth - TOOLBAR_WIDTH / 2 - 12)
  const flipped = selection.y < 96
  const top = flipped ? selection.y + 34 : selection.y - 14

  return (
    <motion.div
      data-selection-toolbar
      initial={{ opacity: 0, y: flipped ? -6 : 6, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 520, damping: 34 }}
      className="fixed z-[60] flex items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--surface-raised)] p-1 shadow-[var(--shadow-raised)]"
      style={{ left, top, transform: `translate(-50%, ${flipped ? '0' : '-100%'})` }}
    >
      {COLORS.map((color) => (
        <button
          key={color}
          onClick={() => onHighlight(color)}
          aria-label={`Highlight ${color}`}
          title={`Highlight ${color}`}
          className="grid h-8 w-8 place-items-center rounded-full transition-transform duration-150 hover:scale-110 active:scale-95"
        >
          <span
            className="block h-[15px] w-[15px] rounded-full ring-1 ring-inset ring-black/15"
            style={{ background: HIGHLIGHT_SWATCH[color] }}
          />
        </button>
      ))}

      <span className="mx-0.5 h-5 w-px bg-[var(--rule)]" />

      {/* Two different things, and the titles carry the difference: one stays
          in the margin beside the passage, the other leaves the book. */}
      <button
        onClick={onNote}
        aria-label="Note in the margin"
        title="Note in the margin"
        className="grid h-8 w-8 place-items-center rounded-full text-ink-secondary transition-colors hover:bg-[var(--accent-wash)] hover:text-ink"
      >
        <StickyNote size={15} strokeWidth={1.7} />
      </button>

      <button
        onClick={onKeep}
        aria-label="Keep in My Notes"
        title="Keep in My Notes"
        className="grid h-8 w-8 place-items-center rounded-full text-ink-secondary transition-colors hover:bg-[var(--accent-wash)] hover:text-ink"
      >
        <NotebookPen size={15} strokeWidth={1.7} />
      </button>

      <button
        onClick={() => {
          onCopy()
          setCopied(true)
          window.setTimeout(() => setCopied(false), 1200)
        }}
        aria-label="Copy"
        title="Copy"
        className="grid h-8 w-8 place-items-center rounded-full text-ink-secondary transition-colors hover:bg-[var(--accent-wash)] hover:text-ink"
      >
        {copied ? <Check size={15} strokeWidth={2} /> : <Copy size={15} strokeWidth={1.7} />}
      </button>
    </motion.div>
  )
}
