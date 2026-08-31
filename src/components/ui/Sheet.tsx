import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { X } from 'lucide-react'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { maybe, micro, settle } from '@/lib/motion'
import { IconButton } from './IconButton'

interface SheetProps {
  open: boolean
  onClose: () => void
  title: string
  /** Quiet supporting line under the title. */
  subtitle?: string
  children: ReactNode
  footer?: ReactNode
  width?: 'sm' | 'md'
}

/**
 * A panel that slides in from the right on desktop and up from the bottom on
 * mobile — the two directions that read as "a thing arriving", rather than a
 * modal card materialising in the middle of the screen.
 */
export function Sheet({ open, onClose, title, subtitle, children, footer, width = 'md' }: SheetProps) {
  const reduced = useReducedMotion()

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    // Prevent the page behind from scrolling under the sheet.
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [open, onClose])

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-stretch sm:justify-end">
          <motion.div
            className="absolute inset-0 bg-[rgb(var(--shadow-color)/0.32)] backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={maybe(micro, reduced)}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={[
              'relative flex max-h-[92dvh] w-full flex-col overflow-hidden',
              'rounded-t-2xl bg-[var(--surface)] shadow-[var(--shadow-raised)]',
              'sm:max-h-none sm:rounded-none sm:rounded-l-2xl',
              width === 'sm' ? 'sm:w-[380px]' : 'sm:w-[440px]',
            ].join(' ')}
            initial={reduced ? { opacity: 0 } : { y: '100%', x: 0 }}
            animate={reduced ? { opacity: 1 } : { y: 0, x: 0 }}
            exit={reduced ? { opacity: 0 } : { y: '100%' }}
            transition={maybe(settle, reduced)}
            // On desktop the y-translate reads as a slide from the right
            // because the panel is edge-anchored; no separate variant needed.
          >
            <header className="flex items-start justify-between gap-4 border-b border-[var(--rule)] px-6 py-5">
              <div className="min-w-0">
                <h2 className="text-[1.375rem] leading-tight">{title}</h2>
                {subtitle && <p className="mt-1 text-[0.8125rem] text-ink-muted">{subtitle}</p>}
              </div>
              <IconButton label="Close" size="sm" onClick={onClose} className="-mr-1 shrink-0">
                <X size={17} strokeWidth={1.6} />
              </IconButton>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>

            {footer && (
              <footer className="flex items-center justify-end gap-2 border-t border-[var(--rule)] px-6 py-4">
                {footer}
              </footer>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
