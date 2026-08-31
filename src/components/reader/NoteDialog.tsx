import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Button } from '@/components/ui/Button'
import { Textarea } from '@/components/ui/Field'

/** Writing a note against a passage. The passage stays visible while typing. */
export function NoteDialog({
  open,
  passage,
  initialNote = '',
  onSave,
  onCancel,
}: {
  open: boolean
  passage: string
  initialNote?: string
  onSave: (note: string) => void
  onCancel: () => void
}) {
  const [note, setNote] = useState(initialNote)

  useEffect(() => {
    if (open) setNote(initialNote)
  }, [open, initialNote])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
      // Enter alone must insert a newline; a note is prose, not a search box.
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) onSave(note)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, note, onSave, onCancel])

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70] grid place-items-center p-6">
          <motion.div
            className="absolute inset-0 bg-[rgb(var(--shadow-color)/0.34)] backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onCancel}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Add a note"
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 300, damping: 28 }}
            className="relative w-full max-w-[440px] rounded-2xl bg-[var(--surface-raised)] p-6 shadow-[var(--shadow-raised)]"
          >
            <blockquote className="mb-4 border-l-2 border-[var(--accent)] pl-3.5 font-reader text-[0.875rem] leading-relaxed text-ink-secondary">
              {passage.length > 260 ? `${passage.slice(0, 260)}…` : passage}
            </blockquote>
            <Textarea
              autoFocus
              rows={4}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="What made you stop here?"
            />
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={onCancel}>
                Cancel
              </Button>
              <Button variant="primary" size="sm" onClick={() => onSave(note)}>
                Save note
              </Button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
