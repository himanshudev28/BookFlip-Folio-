import type { AnnotationTool, InkColor, StrokePoint } from '@/types'

/** Ink colours. Pen is opaque; the highlighter is the same hue, laid as a wash. */
export const INK: Record<InkColor, string> = {
  ink: '#26211c',
  red: '#a8323a',
  blue: '#2f5c8f',
  green: '#40734a',
  yellow: '#c69420',
}

/** Nib widths as a fraction of page width, so ink scales with the page. */
export const NIB: Record<AnnotationTool, number[]> = {
  pen: [0.0022, 0.0038, 0.0062],
  highlighter: [0.016, 0.026, 0.04],
}

export function strokeStyle(tool: AnnotationTool, color: InkColor) {
  return tool === 'highlighter'
    ? { stroke: INK[color], opacity: 0.32, linecap: 'butt' as const, blend: 'multiply' as const }
    : { stroke: INK[color], opacity: 0.95, linecap: 'round' as const, blend: 'normal' as const }
}

/**
 * Turns a list of sampled points into a smooth SVG path.
 *
 * Points come from pointermove, which is jittery and unevenly spaced. Drawing
 * them as straight segments looks like a seismograph, so each segment is a
 * quadratic curve through the midpoints between samples — the classic
 * midpoint-smoothing trick, which is cheap and needs no lookahead, so it works
 * while the stroke is still being drawn.
 */
export function toPath(points: StrokePoint[], width: number, height: number): string {
  if (points.length === 0) return ''
  const px = (p: StrokePoint) => `${(p.x * width).toFixed(2)},${(p.y * height).toFixed(2)}`

  if (points.length === 1) {
    // A dot: a zero-length line, which round caps render as a round nib mark.
    return `M${px(points[0])} L${px(points[0])}`
  }

  let d = `M${px(points[0])}`
  for (let i = 1; i < points.length - 1; i++) {
    const mid = { x: (points[i].x + points[i + 1].x) / 2, y: (points[i].y + points[i + 1].y) / 2 }
    d += ` Q${px(points[i])} ${px(mid)}`
  }
  d += ` L${px(points[points.length - 1])}`
  return d
}

/**
 * Drops points closer together than `min` (in normalised units).
 *
 * A fast pointer can emit hundreds of samples per stroke; storing them all
 * bloats the record and slows redraw for no visible gain.
 */
export function simplify(points: StrokePoint[], min = 0.0025): StrokePoint[] {
  if (points.length < 3) return points
  const out: StrokePoint[] = [points[0]]
  for (const p of points) {
    const last = out[out.length - 1]
    if (Math.hypot(p.x - last.x, p.y - last.y) >= min) out.push(p)
  }
  const final = points[points.length - 1]
  if (out[out.length - 1] !== final) out.push(final)
  return out
}
