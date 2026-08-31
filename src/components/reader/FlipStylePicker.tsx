import { FLIP_STYLES } from '@/lib/flip'
import type { FlipStyle } from '@/types'
import { cn } from '@/lib/cn'

/**
 * Choosing a page-turn style.
 *
 * A row of words would be a guessing game — "Curl" and "Hardcover" mean
 * nothing until you have seen them — so each option carries a miniature book
 * that performs its own turn. The previews are pure CSS: three keyframe sets
 * in `styles/index.css`, no bitmaps and no JavaScript, so they cost nothing to
 * leave running and vanish entirely under `prefers-reduced-motion`.
 */
export function FlipStylePicker({
  value,
  onChange,
  label = 'Page turn',
}: {
  value: FlipStyle
  onChange: (style: FlipStyle) => void
  label?: string
}) {
  return (
    <div className="mb-5">
      <p className="mb-2 text-[0.625rem] font-medium uppercase tracking-[0.11em] text-ink-muted">{label}</p>
      <div className="grid grid-cols-2 gap-2">
        {FLIP_STYLES.map((style) => {
          const active = style.value === value
          return (
            <button
              key={style.value}
              type="button"
              onClick={() => onChange(style.value)}
              aria-pressed={active}
              title={style.hint}
              className={cn(
                'group rounded-xl border p-2 text-left transition-colors duration-150',
                active
                  ? 'border-[var(--accent)] bg-[var(--accent-wash)]'
                  : 'border-[var(--rule)] bg-[var(--surface-sunken)] hover:border-[var(--rule-strong)]',
              )}
            >
              <FlipPreview style={style.value} playing={active} />
              <p className={cn('mt-1.5 text-[0.75rem]', active ? 'text-ink' : 'text-ink-secondary')}>
                {style.label}
              </p>
              <p className="text-[0.625rem] leading-tight text-ink-faint">{style.hint}</p>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/**
 * A two-page miniature whose right leaf turns, over and over, in the style
 * being offered. The selected card animates continuously; the others hold
 * still until hovered, so the panel is not three competing loops at once.
 */
function FlipPreview({ style, playing }: { style: FlipStyle; playing: boolean }) {
  return (
    <span
      aria-hidden
      data-flip-preview={style}
      data-playing={playing || undefined}
      className="folio-flip-preview block"
    >
      <span className="folio-flip-preview__page" />
      <span className="folio-flip-preview__page" />
      <span className="folio-flip-preview__leaf" />
    </span>
  )
}
