import { Link } from 'react-router-dom'

/**
 * The mark.
 *
 * Given `to`, it becomes the way back — every app that puts its name in the
 * corner is promising that clicking it goes home, and a name that looks like a
 * link but is not is a small broken promise. Without `to` it stays inert text,
 * which is what the landing page's own header wants: it is already home.
 *
 * Focus styling is deliberately absent; `:focus-visible` in the base layer
 * already draws the accent outline on everything focusable.
 */
export function Wordmark({ size = 'md', to }: { size?: 'sm' | 'md' | 'lg'; to?: string }) {
  const scale = { sm: 'text-[1.1rem]', md: 'text-[1.35rem]', lg: 'text-[1.75rem]' }[size]
  const className = `font-display leading-none tracking-[-0.015em] text-ink ${scale}`

  const mark = (
    <>
      Folio
      {/* The full stop is the mark. Nothing else — no glyph, no monogram. */}
      <span className="text-[var(--accent)]">.</span>
    </>
  )

  if (!to) return <span className={className}>{mark}</span>

  return (
    <Link
      to={to}
      aria-label="Folio — home"
      className={`${className} inline-block transition-opacity duration-150 hover:opacity-65`}
    >
      {mark}
    </Link>
  )
}
