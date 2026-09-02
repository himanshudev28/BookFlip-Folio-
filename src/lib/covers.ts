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
 * Page count → thickness of the page block, as a percentage of cover width.
 *
 * A percentage rather than pixels, because the same book appears on a 120px
 * card on a phone and a 210px one on a desktop shelf; a fixed 14px block is a
 * doorstop on the first and a pamphlet on the second. Proportional, it is the
 * same book in both.
 *
 * Still logarithmic — the step from 40 pages to 400 should read at a glance
 * while 800 to 1000 need not — but stretched across a range wide enough to
 * actually see. The previous curve put almost every real book between 10 and
 * 14 pixels, which is a distinction only a ruler could make.
 *
 * Roughly: 30 pages ≈ 2%, 150 ≈ 5%, 400 ≈ 7%, 900+ ≈ 9.5%.
 */
export function spineThickness(pageCount: number): number {
  if (pageCount <= 0) return 1.8
  // 20 pages to ~1600 mapped onto 0–1; beyond that a book is simply "thick".
  const t = (Math.log10(Math.max(pageCount, 12)) - 1.3) / 1.9
  const percent = 1.4 + Math.min(1, Math.max(0, t)) * 8.4
  return Math.round(percent * 10) / 10
}

/**
 * Page count → depth of the page block inside the open reader, in pixels.
 *
 * The companion to `spineThickness`, which is a proportion of a cover because
 * a shelf card can be any size. Here the measurement is absolute: the reader
 * fits the page to the viewport, so the block has to be a real number of
 * pixels or a book on a phone would show a hairline and the same book on a
 * desktop a plank.
 *
 * The same logarithmic feel, deliberately shallower than the shelf's. A block
 * seen edge-on beside an open page is in the reader's peripheral vision the
 * whole time they are reading; at shelf proportions it stops being a detail
 * and starts being furniture.
 *
 * Roughly: 30 pages ≈ 4px, 150 ≈ 10px, 400 ≈ 14px, 900+ ≈ 20px.
 */
export function blockDepth(pageCount: number): number {
  if (pageCount <= 0) return 3
  const t = (Math.log10(Math.max(pageCount, 12)) - 1.3) / 1.9
  return Math.round(3 + Math.min(1, Math.max(0, t)) * 17)
}

/**
 * How that depth divides between the two halves of an open book.
 *
 * The whole point of the effect: what is behind you piles up on the left and
 * what is left thins on the right, and the two always sum to the book. Opening
 * an eight-hundred-page book at page 5 should look nothing like opening it at
 * page 700, and until now it looked exactly the same.
 *
 * `page` is the page on the right — the one being read — so the leaves already
 * turned are the ones before it.
 */
export function blockSplit(page: number, pageCount: number, depth: number): { left: number; right: number } {
  if (pageCount <= 1) return { left: 0, right: 0 }
  const read = Math.min(1, Math.max(0, (page - 1) / (pageCount - 1)))
  const left = Math.round(depth * read * 10) / 10
  // Subtracted rather than computed from `1 - read`, so rounding can never
  // make the two halves add up to more or less than the book.
  return { left, right: Math.round((depth - left) * 10) / 10 }
}
