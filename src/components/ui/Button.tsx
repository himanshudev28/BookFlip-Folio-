import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
type Size = 'sm' | 'md' | 'lg'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
}

/**
 * Buttons here are pressed, not clicked — they carry a 1px downward travel on
 * :active and a shadow that collapses with it. That tactility is the whole
 * brief (spec §31), and it is why these are hand-built rather than imported.
 */
const variants: Record<Variant, string> = {
  primary:
    'bg-[var(--accent)] text-[var(--accent-ink)] shadow-[0_1px_2px_rgb(var(--shadow-color)/0.25)] hover:bg-[var(--accent-hover)]',
  secondary:
    'bg-[var(--surface-raised)] text-ink border border-[var(--rule-strong)] shadow-[0_1px_2px_rgb(var(--shadow-color)/0.05)] hover:border-[var(--ink-faint)]',
  ghost: 'text-ink-secondary hover:text-ink hover:bg-[var(--accent-wash)]',
  danger: 'bg-[#8f2f2f] text-[#fdfaf4] hover:bg-[#7a2828]',
}

const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-[0.8125rem] gap-1.5',
  md: 'h-10 px-4 text-[0.875rem] gap-2',
  lg: 'h-12 px-6 text-[0.9375rem] gap-2.5',
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', className, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      className={cn(
        'inline-flex items-center justify-center rounded-full font-medium tracking-[-0.005em]',
        'transition-[background-color,border-color,color,transform,box-shadow] duration-150 ease-[var(--ease-paper)]',
        'active:translate-y-px active:shadow-none',
        'disabled:pointer-events-none disabled:opacity-45',
        'whitespace-nowrap select-none',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  )
})
