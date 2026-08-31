import { cn } from '@/lib/cn'

/**
 * Reading progress as a printed rule rather than a dashboard progress bar —
 * a hairline that fills, with no track chrome, no rounded pill, no percentage
 * badge sitting on top of it.
 */
export function ProgressRule({ progress, className }: { progress: number; className?: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, progress)) * 100)
  return (
    <div
      className={cn('h-px w-full bg-[var(--rule-strong)]', className)}
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={`${pct}% read`}
    >
      <div
        className="h-full bg-[var(--accent)] transition-[width] duration-500 ease-[var(--ease-paper)]"
        style={{ width: `${pct}%` }}
      />
    </div>
  )
}
