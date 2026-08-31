import { motion } from 'motion/react'
import { Eraser, Highlighter, Pen, Trash2, X } from 'lucide-react'
import { INK, NIB } from '@/lib/ink'
import type { ActiveTool } from './AnnotationLayer'
import type { InkColor } from '@/types'
import { cn } from '@/lib/cn'

const COLORS: InkColor[] = ['ink', 'red', 'blue', 'green', 'yellow']

/**
 * The ink palette (spec §13 extended).
 *
 * A vertical strip on the edge of the reading area rather than another bar
 * across the top: it is only present while marking up, it must not eat any
 * more of the page than necessary, and a tool tray belongs beside the page the
 * way a pen sits beside a book.
 */
export function InkToolbar({
  tool,
  setTool,
  color,
  setColor,
  width,
  setWidth,
  onClearPage,
  onClose,
}: {
  tool: ActiveTool
  setTool: (t: ActiveTool) => void
  color: InkColor
  setColor: (c: InkColor) => void
  width: number
  setWidth: (w: number) => void
  onClearPage: () => void
  onClose: () => void
}) {
  const nibs = tool === 'highlighter' ? NIB.highlighter : NIB.pen

  return (
    <motion.div
      initial={{ opacity: 0, x: 16 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 16 }}
      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
      className="absolute right-3 top-1/2 z-30 flex -translate-y-1/2 flex-col items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--surface-raised)]/95 p-1.5 shadow-[var(--shadow-raised)] backdrop-blur-md"
    >
      <Tool label="Pen" active={tool === 'pen'} onClick={() => setTool(tool === 'pen' ? null : 'pen')}>
        <Pen size={16} strokeWidth={1.7} />
      </Tool>
      <Tool
        label="Highlighter"
        active={tool === 'highlighter'}
        onClick={() => setTool(tool === 'highlighter' ? null : 'highlighter')}
      >
        <Highlighter size={16} strokeWidth={1.7} />
      </Tool>
      <Tool label="Eraser" active={tool === 'eraser'} onClick={() => setTool(tool === 'eraser' ? null : 'eraser')}>
        <Eraser size={16} strokeWidth={1.7} />
      </Tool>

      {tool && tool !== 'eraser' && (
        <>
          <span className="my-0.5 h-px w-5 bg-[var(--rule)]" />
          {COLORS.map((c) => (
            <button
              key={c}
              onClick={() => setColor(c)}
              aria-label={`Ink colour ${c}`}
              aria-pressed={color === c}
              className={cn(
                'grid h-7 w-7 place-items-center rounded-full transition-transform duration-150',
                color === c ? 'scale-100' : 'scale-90 hover:scale-100',
              )}
            >
              <span
                className={cn(
                  'block rounded-full ring-1 ring-inset ring-black/20',
                  color === c ? 'h-[15px] w-[15px] ring-2 ring-[var(--ink)]' : 'h-3 w-3',
                )}
                style={{ background: INK[c] }}
              />
            </button>
          ))}

          <span className="my-0.5 h-px w-5 bg-[var(--rule)]" />
          {nibs.map((w) => (
            <button
              key={w}
              onClick={() => setWidth(w)}
              aria-label={`Nib width ${Math.round(w * 1000)}`}
              aria-pressed={Math.abs(width - w) < 0.0001}
              className="grid h-6 w-7 place-items-center rounded-md transition-colors hover:bg-[var(--accent-wash)]"
            >
              <span
                className="block rounded-full"
                style={{
                  width: Math.max(3, w * 320),
                  height: Math.max(3, w * 320),
                  background: Math.abs(width - w) < 0.0001 ? 'var(--ink)' : 'var(--ink-faint)',
                }}
              />
            </button>
          ))}
        </>
      )}

      <span className="my-0.5 h-px w-5 bg-[var(--rule)]" />
      <Tool label="Clear ink on this page" onClick={onClearPage} danger>
        <Trash2 size={15} strokeWidth={1.7} />
      </Tool>
      <Tool label="Put the pens away" onClick={onClose}>
        <X size={15} strokeWidth={1.8} />
      </Tool>
    </motion.div>
  )
}

function Tool({
  label,
  active = false,
  danger = false,
  onClick,
  children,
}: {
  label: string
  active?: boolean
  danger?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={cn(
        'grid h-9 w-9 place-items-center rounded-full transition-colors duration-150',
        active
          ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
          : danger
            ? 'text-[#a13b3b] hover:bg-[#a13b3b]/10'
            : 'text-ink-secondary hover:bg-[var(--accent-wash)] hover:text-ink',
      )}
    >
      {children}
    </button>
  )
}
