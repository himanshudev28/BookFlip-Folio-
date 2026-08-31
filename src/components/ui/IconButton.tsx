import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string
  size?: 'sm' | 'md'
}

/** Icon-only control. `label` is required — an unlabelled icon is a bug. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, size = 'md', className, children, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      aria-label={label}
      title={label}
      className={cn(
        'inline-grid place-items-center rounded-full text-ink-secondary',
        'transition-[background-color,color,transform] duration-150 ease-[var(--ease-paper)]',
        'hover:bg-[var(--accent-wash)] hover:text-ink active:translate-y-px',
        'disabled:pointer-events-none disabled:opacity-40',
        size === 'sm' ? 'h-8 w-8' : 'h-10 w-10',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
})
