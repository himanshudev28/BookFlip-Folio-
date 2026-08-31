import { useLayoutEffect, useRef, useState } from 'react'

/**
 * Observes an element's box. The reader needs this rather than window size:
 * the book must fit the space left over after the toolbars, which changes with
 * chrome visibility and orientation, not just with the window.
 */
export function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })

  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    const observer = new ResizeObserver(([entry]) => {
      const box = entry.contentRect
      // Rounded so sub-pixel resize noise cannot invalidate the bitmap cache,
      // which is keyed by render scale.
      setSize({ width: Math.round(box.width), height: Math.round(box.height) })
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  return [ref, size] as const
}
