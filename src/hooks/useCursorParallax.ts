import { useEffect, useRef } from 'react'
import { useMotionValue, useSpring, type MotionValue } from 'motion/react'
import { useReducedMotion } from './useReducedMotion'

/**
 * Pointer position as two springs, normalised to −0.5…0.5 across the window.
 *
 * Heavily damped on purpose. An object that tracks the cursor exactly reads as
 * a CSS demo; one that lags and settles reads as something with mass. Returns
 * dead-still values when the visitor has asked for reduced motion.
 */
export function useCursorParallax(): { x: MotionValue<number>; y: MotionValue<number>; reduced: boolean } {
  const reduced = useReducedMotion()
  const rawX = useMotionValue(0)
  const rawY = useMotionValue(0)
  const x = useSpring(rawX, { stiffness: 70, damping: 20, mass: 0.6 })
  const y = useSpring(rawY, { stiffness: 70, damping: 20, mass: 0.6 })
  const frame = useRef(0)

  useEffect(() => {
    if (reduced) return
    const onMove = (e: PointerEvent) => {
      // Coalesced into one write per frame; pointermove can fire far more
      // often than the display refreshes.
      if (frame.current) return
      frame.current = requestAnimationFrame(() => {
        frame.current = 0
        rawX.set(e.clientX / window.innerWidth - 0.5)
        rawY.set(e.clientY / window.innerHeight - 0.5)
      })
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onMove)
      if (frame.current) cancelAnimationFrame(frame.current)
    }
  }, [reduced, rawX, rawY])

  return { x, y, reduced }
}
