import type { Highlight, HighlightRect } from '@/types'

/**
 * Highlight anchoring.
 *
 * A highlight is stored as rectangles normalised to the page box — 0–1 on both
 * axes — rather than as pixels. That single decision is what lets a highlight
 * survive a zoom change, a window resize, a different device pixel ratio, and
 * a re-render at a completely different scale: the same fractions re-project
 * onto whatever size the page happens to be now.
 *
 * The selected text and the range of text-item indices are stored alongside as
 * a secondary anchor, so a highlight can still be identified (and repaired) if
 * the geometry is ever rebuilt differently.
 */

export interface SelectionAnchor {
  pageNumber: number
  text: string
  rects: HighlightRect[]
  startItem: number
  endItem: number
}

/** The page element a DOM node belongs to, or null if it is outside any page. */
export function pageElementFor(node: Node | null): HTMLElement | null {
  const el = node instanceof HTMLElement ? node : (node?.parentElement ?? null)
  return el?.closest<HTMLElement>('[data-page-number]') ?? null
}

/**
 * Converts the current selection into a storable anchor.
 *
 * Returns null when the selection is empty, collapsed, or spans more than one
 * page — a highlight that straddles a spread has no single page to belong to,
 * and silently truncating it would put the note on the wrong page later.
 */
export function anchorFromSelection(selection: Selection | null): SelectionAnchor | null {
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null

  const text = selection.toString().trim()
  if (!text) return null

  const range = selection.getRangeAt(0)
  const startPage = pageElementFor(range.startContainer)
  const endPage = pageElementFor(range.endContainer)
  if (!startPage || startPage !== endPage) return null

  const pageNumber = Number(startPage.dataset.pageNumber)
  if (!Number.isFinite(pageNumber)) return null

  const pageRect = startPage.getBoundingClientRect()
  if (pageRect.width === 0 || pageRect.height === 0) return null

  const rects = mergeRects(
    Array.from(range.getClientRects())
      // Zero-area rects appear at line boundaries and would render as slivers.
      .filter((r) => r.width > 0.5 && r.height > 0.5)
      .map((r) => ({
        x: (r.left - pageRect.left) / pageRect.width,
        y: (r.top - pageRect.top) / pageRect.height,
        width: r.width / pageRect.width,
        height: r.height / pageRect.height,
      })),
  )
  if (rects.length === 0) return null

  const { startItem, endItem } = itemRange(range, startPage)
  return { pageNumber, text, rects, startItem, endItem }
}

/**
 * Joins rectangles that sit on the same line.
 *
 * `getClientRects` returns one rect per text run, so a highlighted sentence
 * crossing several spans comes back as a row of adjacent boxes. Drawn as-is
 * they show seams and doubled opacity where they overlap; merged, a line of
 * highlight looks like one stroke of a marker.
 */
function mergeRects(rects: HighlightRect[]): HighlightRect[] {
  if (rects.length === 0) return []
  const sorted = [...rects].sort((a, b) => a.y - b.y || a.x - b.x)
  const out: HighlightRect[] = []

  for (const rect of sorted) {
    const last = out[out.length - 1]
    const sameLine =
      last !== undefined &&
      Math.abs(last.y - rect.y) < rect.height * 0.55 &&
      rect.x <= last.x + last.width + rect.height * 0.4

    if (sameLine) {
      const right = Math.max(last.x + last.width, rect.x + rect.width)
      const bottom = Math.max(last.y + last.height, rect.y + rect.height)
      last.x = Math.min(last.x, rect.x)
      last.y = Math.min(last.y, rect.y)
      last.width = right - last.x
      last.height = bottom - last.y
    } else {
      out.push({ ...rect })
    }
  }
  return out
}

function itemRange(range: Range, pageEl: HTMLElement): { startItem: number; endItem: number } {
  const spans = Array.from(pageEl.querySelectorAll<HTMLElement>('.folio-text-layer > span'))
  let startItem = -1
  let endItem = -1

  for (const span of spans) {
    if (!range.intersectsNode(span)) continue
    const index = Number(span.dataset.item)
    if (!Number.isFinite(index)) continue
    if (startItem === -1 || index < startItem) startItem = index
    if (index > endItem) endItem = index
  }
  return { startItem, endItem }
}

/** CSS box for a stored rect, as percentages so it scales with the page. */
export function rectStyle(rect: HighlightRect): React.CSSProperties {
  return {
    left: `${rect.x * 100}%`,
    top: `${rect.y * 100}%`,
    width: `${rect.width * 100}%`,
    height: `${rect.height * 100}%`,
  }
}

export const HIGHLIGHT_VARS: Record<Highlight['color'], string> = {
  yellow: 'var(--hl-yellow)',
  green: 'var(--hl-green)',
  blue: 'var(--hl-blue)',
  pink: 'var(--hl-pink)',
}

/** Solid swatch colours for menus and list rows, where a wash reads as muddy. */
export const HIGHLIGHT_SWATCH: Record<Highlight['color'], string> = {
  yellow: '#d9a527',
  green: '#6f9a55',
  blue: '#5b83ad',
  pink: '#bd6285',
}
