import { motion } from 'motion/react'
import { LayoutGrid, Library, Rows3 } from 'lucide-react'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { cn } from '@/lib/cn'
import type { ShelfView } from '@/types'

const VIEWS: { id: ShelfView; label: string; icon: typeof Library; hint: string }[] = [
  { id: 'shelf', label: 'Shelf', icon: Library, hint: 'Books standing on a shelf' },
  { id: 'grid', label: 'Grid', icon: LayoutGrid, hint: 'Covers in a grid' },
  { id: 'list', label: 'List', icon: Rows3, hint: 'A dense list' },
]

/**
 * Shelf · Grid · List.
 *
 * A segmented control with a marker that slides between the three rather than
 * three buttons that light up — the shared layout id makes the change of view
 * feel like moving a dial on one object, which is what it is.
 *
 * Labels are hidden on narrow screens, where three words and three icons will
 * not fit beside a search field; the icons keep their accessible names.
 */
export function ViewToggle({ value, onChange }: { value: ShelfView; onChange: (view: ShelfView) => void }) {
  const reduced = useReducedMotion()

  return (
    <div
      role="radiogroup"
      aria-label="Shelf layout"
      className="flex items-center gap-0.5 rounded-full border border-[var(--rule)] bg-[var(--surface)] p-0.5"
    >
      {VIEWS.map(({ id, label, icon: Icon, hint }) => {
        const active = value === id
        return (
          <button
            key={id}
            role="radio"
            aria-checked={active}
            aria-label={hint}
            title={hint}
            onClick={() => onChange(id)}
            className={cn(
              'relative flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[0.75rem] font-medium transition-colors duration-150 sm:px-3',
              active ? 'text-ink' : 'text-ink-muted hover:text-ink-secondary',
            )}
          >
            {active && (
              <motion.span
                layoutId="view-toggle-marker"
                className="absolute inset-0 rounded-full bg-[var(--surface-raised)] shadow-[var(--shadow-sm)] ring-1 ring-[var(--rule)]"
                transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 40 }}
              />
            )}
            <Icon size={14} strokeWidth={active ? 2 : 1.6} className="relative" />
            <span className="relative hidden sm:inline">{label}</span>
          </button>
        )
      })}
    </div>
  )
}
