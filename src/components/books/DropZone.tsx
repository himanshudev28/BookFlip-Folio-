import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { maybe, micro, settle } from '@/lib/motion'

/**
 * Whole-window drop target.
 *
 * Rather than parking a dashed rectangle permanently on the shelf, the desk
 * only reveals itself when a file is actually over the window — the shelf
 * stays clean, and the affordance appears exactly when it is relevant
 * (spec §6: "Drop zone should visually resemble placing a book onto a desk").
 */
export function DropZone({ onFiles }: { onFiles: (files: File[]) => void }) {
  const [active, setActive] = useState(false)
  const depth = useRef(0)
  const reduced = useReducedMotion()

  const handleDrop = useCallback(
    (e: DragEvent) => {
      e.preventDefault()
      depth.current = 0
      setActive(false)
      const files = Array.from(e.dataTransfer?.files ?? [])
      if (files.length) onFiles(files)
    },
    [onFiles],
  )

  useEffect(() => {
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')

    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return
      // dragenter/leave fire for every child element crossed; a depth counter
      // is the only reliable way to know when the pointer truly left.
      depth.current += 1
      setActive(true)
    }
    const onLeave = () => {
      depth.current = Math.max(0, depth.current - 1)
      if (depth.current === 0) setActive(false)
    }
    const onOver = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault()
    }

    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('dragover', onOver)
    window.addEventListener('drop', handleDrop)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('drop', handleDrop)
    }
  }, [handleDrop])

  return (
    <AnimatePresence>
      {active && (
        <motion.div
          className="pointer-events-none fixed inset-0 z-[70] grid place-items-center p-8"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={maybe(micro, reduced)}
        >
          <div className="absolute inset-0 bg-[rgb(var(--shadow-color)/0.28)] backdrop-blur-[3px]" />

          <motion.div
            className="grain relative flex flex-col items-center rounded-2xl border-2 border-dashed border-[var(--rule-strong)] bg-[var(--surface-raised)] px-16 py-14 shadow-[var(--shadow-raised)]"
            initial={reduced ? false : { scale: 0.94, y: 10 }}
            animate={{ scale: 1, y: 0 }}
            exit={reduced ? undefined : { scale: 0.97, opacity: 0 }}
            transition={maybe(settle, reduced)}
          >
            {/* A book descending onto the desk, mid-drop. */}
            <motion.div
              className="relative mb-7 h-16 w-11 rounded-[2px_3px_3px_2px] bg-gradient-to-br from-[#6d2b32] to-[#4c1c22] shadow-[var(--shadow-book-lifted)]"
              animate={reduced ? undefined : { y: [0, -6, 0] }}
              transition={reduced ? undefined : { duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
            >
              <div className="absolute inset-y-0 left-0 w-[12%] bg-black/25" />
            </motion.div>
            <div
              aria-hidden
              className="absolute left-1/2 top-[5.9rem] h-2 w-10 -translate-x-1/2 rounded-[50%] bg-[rgb(var(--shadow-color)/0.22)] blur-md"
            />

            <p className="font-display text-[1.75rem] leading-none text-ink">Bring a book in.</p>
            <p className="mt-2.5 text-[0.8125rem] text-ink-muted">
              Drop a PDF anywhere. It stays on this device.
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
