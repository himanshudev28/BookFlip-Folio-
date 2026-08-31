import { useCallback, useEffect, useState } from 'react'
import { anchorFromSelection, type SelectionAnchor } from '@/lib/highlights/anchor'

export interface ActiveSelection {
  anchor: SelectionAnchor
  /** Viewport coordinates for the toolbar to point at. */
  x: number
  y: number
}

/**
 * Watches for a finished text selection inside a page.
 *
 * Deliberately driven by `pointerup`/`keyup` rather than `selectionchange`:
 * the latter fires continuously while dragging, which would make the toolbar
 * chase the cursor across the page.
 */
export function useTextSelection(enabled: boolean) {
  const [selection, setSelection] = useState<ActiveSelection | null>(null)

  const clear = useCallback(() => {
    setSelection(null)
    window.getSelection()?.removeAllRanges()
  }, [])

  useEffect(() => {
    if (!enabled) return

    const settle = () => {
      // One tick, so the browser has finished extending the selection.
      window.setTimeout(() => {
        const sel = window.getSelection()
        const anchor = anchorFromSelection(sel)
        if (!anchor || !sel) {
          setSelection(null)
          return
        }
        const rect = sel.getRangeAt(0).getBoundingClientRect()
        setSelection({ anchor, x: rect.left + rect.width / 2, y: rect.top })
      }, 0)
    }

    const onPointerDown = (e: PointerEvent) => {
      // A click on the toolbar must not dismiss the selection it acts on.
      if ((e.target as HTMLElement).closest('[data-selection-toolbar]')) return
      setSelection(null)
    }

    document.addEventListener('pointerup', settle)
    document.addEventListener('keyup', settle)
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => {
      document.removeEventListener('pointerup', settle)
      document.removeEventListener('keyup', settle)
      document.removeEventListener('pointerdown', onPointerDown, true)
    }
  }, [enabled])

  return { selection, clear }
}
