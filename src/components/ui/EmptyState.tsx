import type { ReactNode } from 'react'

/**
 * Editorial empty states (spec §29). These are the only place in the app where
 * the display serif runs at body-copy size — an empty shelf should read like a
 * line from a book, not a system message.
 */
export function EmptyState({
  headline,
  body,
  action,
  ornament,
}: {
  headline: string
  body: string
  action?: ReactNode
  ornament?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-24 text-center">
      {ornament && <div className="mb-8">{ornament}</div>}
      <h2 className="font-display text-[1.75rem] leading-tight text-ink">{headline}</h2>
      <p className="mt-2.5 max-w-[34ch] text-[0.875rem] leading-relaxed text-ink-muted">{body}</p>
      {action && <div className="mt-7">{action}</div>}
    </div>
  )
}
