import { useEffect, useState } from 'react'

/**
 * Reads `prefers-reduced-motion` reactively.
 *
 * The CSS media query in index.css already flattens transitions, but spring
 * physics run in JS — those need to be *replaced* with instant state, not
 * shortened. Every animated surface in Folio consults this.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduced(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  return reduced
}
