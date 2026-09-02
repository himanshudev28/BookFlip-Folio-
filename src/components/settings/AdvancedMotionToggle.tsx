import { Sparkles } from 'lucide-react'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { settingsRepo } from '@/lib/db'
import { cn } from '@/lib/cn'
import type { Settings } from '@/types'

/** What the switch actually governs, said plainly rather than promised vaguely. */
const COVERED = [
  'A book you add falls onto the shelf',
  'A cover lifts and opens into the reader',
  'A removed book slides out and the shelf closes up',
  'A highlight is drawn on like a marker stroke',
]

/**
 * The switch for the set pieces (spec §38).
 *
 * Its own control, and worth being clear about why it is not a fourth option
 * on Motion. Motion is about how much the app is allowed to move at all — it
 * governs the page turn, every hover, every panel. This governs four
 * choreographed sequences and nothing else, and the reader who wants it off is
 * usually not motion-sensitive at all: they have opened nine hundred books and
 * would like the nine hundred and first to be there when they tap it.
 *
 * So the panel lists exactly what stops, and says exactly what does not.
 */
export function AdvancedMotionToggle({ settings }: { settings: Settings }) {
  const reduced = useReducedMotion()
  const on = settings.advancedMotion
  // A switch that claims to be on while the system has overruled it is lying.
  const effective = on && !reduced

  return (
    <div>
      <div className="flex items-start justify-between gap-4 rounded-xl border border-[var(--rule)] bg-[var(--surface)] p-4">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={cn(
              'mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full transition-colors duration-200',
              effective ? 'bg-[var(--accent)] text-[var(--accent-ink)]' : 'bg-[var(--surface-sunken)] text-ink-faint',
            )}
          >
            <Sparkles size={15} strokeWidth={1.8} />
          </span>
          <div className="min-w-0">
            <p className="font-ui text-[0.875rem] font-medium text-ink">Advanced animations</p>
            <p className="mt-1 max-w-[46ch] text-[0.8125rem] leading-relaxed text-ink-muted">
              The set pieces — a book landing, a cover opening, a mark being drawn. Turning them off
              leaves every other animation exactly as it is.
            </p>
          </div>
        </div>

        <button
          role="switch"
          aria-checked={on}
          aria-label="Advanced animations"
          onClick={() => void settingsRepo.update({ advancedMotion: !on })}
          className={cn(
            'relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 ease-[var(--ease-paper)]',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]',
            on ? 'bg-[var(--accent)]' : 'bg-[var(--rule-strong)]',
          )}
        >
          <span
            aria-hidden
            className={cn(
              'absolute top-0.5 h-5 w-5 rounded-full bg-[var(--surface-raised)] shadow-[var(--shadow-sm)]',
              'transition-[left] duration-200 ease-[var(--ease-paper)] motion-reduce:transition-none',
              on ? 'left-[1.375rem]' : 'left-0.5',
            )}
          />
        </button>
      </div>

      {reduced && (
        <p className="mt-3 rounded-lg bg-[var(--surface-sunken)] p-3 text-[0.75rem] leading-relaxed text-ink-secondary">
          Your system is set to reduce motion, so these are off however this switch is set. That
          setting wins here — it is not a preference for an app to argue with.
        </p>
      )}

      <ul className="mt-4 space-y-1.5">
        {COVERED.map((line) => (
          <li
            key={line}
            className={cn(
              'flex items-start gap-2.5 text-[0.75rem] leading-relaxed transition-colors duration-200',
              effective ? 'text-ink-secondary' : 'text-ink-faint line-through decoration-[var(--rule-strong)]',
            )}
          >
            <span
              aria-hidden
              className={cn(
                'mt-[7px] h-1 w-1 shrink-0 rounded-full',
                effective ? 'bg-[var(--accent)]' : 'bg-[var(--rule-strong)]',
              )}
            />
            {line}
          </li>
        ))}
      </ul>

      <p className="mt-3 border-t border-[var(--rule)] pt-3 text-[0.75rem] leading-relaxed text-ink-faint">
        Page turns, hovers, panels and the shelf reflowing are not affected. Those follow{' '}
        <span className="text-ink-secondary">Motion</span>, under Reading.
      </p>
    </div>
  )
}
