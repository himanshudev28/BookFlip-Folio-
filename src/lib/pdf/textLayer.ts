import type { TextItemBox } from './PdfDocument'

/**
 * Builds the invisible, selectable text layer that sits over a rendered page.
 *
 * The canvas is a picture — it carries no text. Selection, copy and
 * highlighting all come from this layer: one absolutely-positioned span per
 * text run, transparent, aligned to the glyphs underneath.
 *
 * Each span is horizontally scaled so its rendered width matches the width
 * pdf.js reports for the run. Without that, the browser's fallback font is a
 * different width from the embedded one and selection rectangles drift away
 * from the glyphs they are supposed to cover — which would in turn misplace
 * every highlight.
 */
export function buildTextLayer(container: HTMLElement, boxes: TextItemBox[], scale: number): void {
  container.textContent = ''
  const frag = document.createDocumentFragment()

  for (const box of boxes) {
    const span = document.createElement('span')
    span.textContent = box.text
    span.dataset.item = String(box.index)

    const style = span.style
    style.position = 'absolute'
    style.left = `${box.left * scale}px`
    style.top = `${box.top * scale}px`
    style.fontSize = `${box.height * scale}px`
    style.fontFamily = 'sans-serif'
    style.transformOrigin = '0 0'
    style.whiteSpace = 'pre'
    style.lineHeight = '1'
    if (box.angle !== 0) style.rotate = `${box.angle}rad`

    frag.appendChild(span)
  }

  container.appendChild(frag)

  // Width correction has to happen after layout, in one batch, so the browser
  // performs a single reflow rather than one per span.
  const spans = container.children
  for (let i = 0; i < spans.length; i++) {
    const span = spans[i] as HTMLElement
    const box = boxes[i]
    if (!box.width) continue
    const actual = span.getBoundingClientRect().width
    const target = box.width * scale
    if (actual > 0 && target > 0) {
      const existing = span.style.rotate ? `rotate(${span.style.rotate})` : ''
      span.style.transform = `${existing} scaleX(${target / actual})`
      span.style.rotate = ''
    }
  }
}

/** Styles the layer itself. Kept here so the reader cannot forget any of it. */
export const TEXT_LAYER_CLASS = 'folio-text-layer'
