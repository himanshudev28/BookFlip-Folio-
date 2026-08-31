/**
 * Cuts a rendered page into vertical strips for the page-curl.
 *
 * The curl bends a sheet by rotating a chain of nested strips, each slightly
 * more than the last. Every strip needs its own picture of its column of the
 * page, and a single `<canvas>` element can only live at one place in the DOM —
 * hence real copies.
 *
 * The cost is one `drawImage` per strip, paid once when a turn begins, not per
 * frame. For a 1200×1700 page that is a fraction of a millisecond of GPU blit
 * per strip; the alternative (encoding the page to a blob URL so several
 * elements can share it) costs tens of milliseconds on the very interaction
 * that has to feel instant.
 */
export function sliceCanvas(source: HTMLCanvasElement, count: number): HTMLCanvasElement[] {
  const slices: HTMLCanvasElement[] = []
  // Integer boundaries, and the last strip absorbs the remainder, so the strips
  // reassemble into exactly the source width with no seam or missing column.
  const step = source.width / count

  for (let i = 0; i < count; i++) {
    const x0 = Math.round(i * step)
    const x1 = i === count - 1 ? source.width : Math.round((i + 1) * step)
    const width = Math.max(1, x1 - x0)

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = source.height

    // Deliberately NOT `{ alpha: false }`. An opaque backing store is
    // initialised to black, so any path that leaves a strip undrawn paints a
    // black slab across the page. With alpha, the same mistake is merely
    // invisible — a far less alarming failure for something this visible.
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, width, source.height)
      if (source.width > 0 && source.height > 0) {
        ctx.drawImage(source, x0, 0, width, source.height, 0, 0, width, source.height)
      }
    }
    slices.push(canvas)
  }

  return slices
}

/** Fractional boundaries of each strip, 0–1, matching sliceCanvas exactly. */
export function sliceBounds(count: number): Array<{ start: number; end: number }> {
  const bounds: Array<{ start: number; end: number }> = []
  for (let i = 0; i < count; i++) {
    bounds.push({ start: i / count, end: (i + 1) / count })
  }
  return bounds
}

/** Frees a strip's backing store immediately rather than waiting for GC. */
export function disposeSlices(slices: HTMLCanvasElement[]): void {
  for (const c of slices) {
    c.width = 0
    c.height = 0
  }
}
