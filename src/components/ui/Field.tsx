import { forwardRef, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

const shared =
  'w-full rounded-lg bg-[var(--surface-sunken)] px-3 py-2 text-[0.875rem] text-ink ' +
  'border border-transparent placeholder:text-ink-faint ' +
  'transition-[border-color,background-color] duration-150 ' +
  'focus:border-[var(--rule-strong)] focus:bg-[var(--surface-raised)] focus:outline-none'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    return <input ref={ref} className={cn(shared, 'h-10', className)} {...props} />
  },
)

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...props }, ref) {
    return <textarea ref={ref} className={cn(shared, 'resize-none leading-relaxed', className)} {...props} />
  },
)

export function Label({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return (
    <label
      htmlFor={htmlFor}
      className="mb-1.5 block text-[0.6875rem] font-medium uppercase tracking-[0.09em] text-ink-muted"
    >
      {children}
    </label>
  )
}
