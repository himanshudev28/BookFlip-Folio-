import { memo, useRef, useState } from 'react'
import { usePageAnnotations } from '@/hooks/useAnnotations'
import { annotationsRepo } from '@/lib/db'
import { simplify, strokeStyle, toPath } from '@/lib/ink'
import type { AnnotationTool, InkColor, StrokePoint } from '@/types'

export type ActiveTool = AnnotationTool | 'eraser' | null

interface AnnotationLayerProps {
  bookId: string
  pageNumber: number
  tool: ActiveTool
  color: InkColor
  width: number
  /** Page box in CSS pixels — strokes are stored normalised to it. */
  cssWidth: number
  cssHeight: number
}

const ERASER_RADIUS = 0.018

/**
 * Freehand ink over one page.
 *
 * Coordinates are normalised to the page box, exactly as text highlights are,
 * so a stroke drawn at one zoom sits in the right place at any other. The
 * layer only takes pointer events while a tool is active — otherwise it must
 * stay transparent to them, or it would swallow both text selection and the
 * page-turn drag.
 *
 * The stroke in progress is kept in local state and committed to the database
 * once on release: writing every pointermove would put hundreds of records
 * through IndexedDB per stroke.
 */
export const AnnotationLayer = memo(function AnnotationLayer({
  bookId,
  pageNumber,
  tool,
  color,
  width,
  cssWidth,
  cssHeight,
}: AnnotationLayerProps) {
  const saved = usePageAnnotations(bookId, pageNumber)
  const [live, setLive] = useState<StrokePoint[] | null>(null)
  const drawing = useRef(false)
  const svgRef = useRef<SVGSVGElement>(null)
  const erased = useRef<Set<string>>(new Set())

  const active = tool !== null

  function pointAt(e: React.PointerEvent): StrokePoint | null {
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return null
    return { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height }
  }

  function onDown(e: React.PointerEvent) {
    if (!active) return
    const p = pointAt(e)
    if (!p) return
    // Claim the gesture so it cannot also become a page turn.
    e.stopPropagation()
    e.preventDefault()
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
    drawing.current = true

    if (tool === 'eraser') {
      erased.current = new Set()
      erase(p)
    } else {
      setLive([p])
    }
  }

  function onMove(e: React.PointerEvent) {
    if (!drawing.current) return
    const p = pointAt(e)
    if (!p) return
    e.stopPropagation()
    if (tool === 'eraser') erase(p)
    else setLive((pts) => (pts ? [...pts, p] : [p]))
  }

  function onUp(e: React.PointerEvent) {
    if (!drawing.current) return
    drawing.current = false
    e.stopPropagation()

    if (tool === 'eraser') {
      const ids = [...erased.current]
      erased.current = new Set()
      if (ids.length) void annotationsRepo.remove(ids)
      return
    }

    const points = live ? simplify(live) : []
    setLive(null)
    if (points.length === 0 || tool === null) return
    void annotationsRepo.add({ bookId, pageNumber, tool, color, width, points })
  }

  function erase(at: StrokePoint) {
    if (!saved) return
    const remaining = saved.filter((s) => !erased.current.has(s.id))
    for (const id of annotationsRepo.hitTest(remaining, at, ERASER_RADIUS)) erased.current.add(id)
    // Re-render so rubbed-out strokes disappear under the cursor immediately,
    // rather than only once the pointer is lifted.
    setLive((v) => (v ? [...v] : null))
  }

  const visible = (saved ?? []).filter((s) => !erased.current.has(s.id))
  const liveStyle = tool && tool !== 'eraser' ? strokeStyle(tool, color) : null

  return (
    <svg
      ref={svgRef}
      width={cssWidth}
      height={cssHeight}
      viewBox={`0 0 ${cssWidth} ${cssHeight}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      style={{
        position: 'absolute',
        inset: 0,
        // Transparent to pointers unless a tool is in hand, so text selection
        // and the page-turn drag keep working.
        pointerEvents: active ? 'auto' : 'none',
        touchAction: active ? 'none' : undefined,
        cursor: active ? 'crosshair' : undefined,
        zIndex: 3,
      }}
    >
      {visible.map((s) => {
        const st = strokeStyle(s.tool, s.color)
        return (
          <path
            key={s.id}
            d={toPath(s.points, cssWidth, cssHeight)}
            fill="none"
            stroke={st.stroke}
            strokeOpacity={st.opacity}
            strokeWidth={s.width * cssWidth}
            strokeLinecap={st.linecap}
            strokeLinejoin="round"
            style={{ mixBlendMode: st.blend }}
          />
        )
      })}

      {live && liveStyle && (
        <path
          d={toPath(live, cssWidth, cssHeight)}
          fill="none"
          stroke={liveStyle.stroke}
          strokeOpacity={liveStyle.opacity}
          strokeWidth={width * cssWidth}
          strokeLinecap={liveStyle.linecap}
          strokeLinejoin="round"
          style={{ mixBlendMode: liveStyle.blend }}
        />
      )}
    </svg>
  )
})
