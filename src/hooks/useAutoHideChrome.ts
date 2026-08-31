import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Reader controls that get out of the way (spec §12, §13).
 *
 * They reappear on any pointer movement or key press and retire after a pause.
 * The hold is deliberately released while a menu or panel is open — chrome
 * vanishing underneath an open settings panel would be maddening.
 */
export function useAutoHideChrome(enabled: boolean, holdOpen: boolean, delay = 2600) {
  const [visible, setVisible] = useState(true)
  const timer = useRef<number | null>(null)

  const wake = useCallback(() => {
    setVisible(true)
    if (timer.current) window.clearTimeout(timer.current)
    if (!enabled || holdOpen) return
    timer.current = window.setTimeout(() => setVisible(false), delay)
  }, [enabled, holdOpen, delay])

  useEffect(() => {
    wake()
    if (!enabled || holdOpen) {
      setVisible(true)
      return
    }
    const events: Array<keyof WindowEventMap> = ['pointermove', 'pointerdown', 'keydown', 'wheel']
    events.forEach((e) => window.addEventListener(e, wake, { passive: true }))
    return () => {
      events.forEach((e) => window.removeEventListener(e, wake))
      if (timer.current) window.clearTimeout(timer.current)
    }
  }, [enabled, holdOpen, wake])

  return { visible, wake }
}
