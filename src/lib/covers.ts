/**
 * Generated cover art for books whose first page makes a poor cover (or which
 * failed to rasterise).
 *
 * The palette is a set of real bookbinding cloth colours — oxblood, forest,
 * indigo, tan, slate, plum. Picking deterministically from the title means a
 * given book always looks the same, so the shelf stays recognisable.
 */
export interface Cloth {
  base: string
  deep: string
  foil: string
}

const CLOTHS: Cloth[] = [
  { base: '#6d2b32', deep: '#4c1c22', foil: '#e6cfa8' }, // oxblood
  { base: '#2f4436', deep: '#1d2c23', foil: '#dbcaa4' }, // forest
  { base: '#2b3a54', deep: '#1a2536', foil: '#d5c9a6' }, // indigo
  { base: '#7a5c38', deep: '#543e25', foil: '#f0e2c4' }, // tan calf
  { base: '#3d3a38', deep: '#262422', foil: '#cfc6b4' }, // slate
  { base: '#4a2f45', deep: '#311e2e', foil: '#e0cdc0' }, // plum
  { base: '#1f4442', deep: '#122b2a', foil: '#d3c6a2' }, // teal
  { base: '#733f28', deep: '#4f2919', foil: '#eddcbb' }, // russet
]

function hash(input: string): number {
  let h = 2166136261
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return Math.abs(h)
}

export function clothFor(seed: string): Cloth {
  return CLOTHS[hash(seed || 'folio') % CLOTHS.length]
}

/**
 * Page count → visible thickness of the page block, in pixels.
 *
 * Logarithmic, because the difference between 20 and 200 pages should read
 * clearly while 800 and 1000 need not. Clamped so nothing looks like a pamphlet
 * or a doorstop.
 */
export function spineThickness(pageCount: number): number {
  if (pageCount <= 0) return 5
  const t = Math.log10(Math.max(pageCount, 10)) * 6.5 - 3
  return Math.round(Math.min(16, Math.max(4, t)))
}
