import type { BackdropId } from '@/types'
import walnutUrl from '@/assets/backdrops/walnut.webp?url'
import linenUrl from '@/assets/backdrops/linen.webp?url'
import slateUrl from '@/assets/backdrops/slate.webp?url'
import duskUrl from '@/assets/backdrops/dusk.webp?url'

/**
 * The surfaces a book can be read on.
 *
 * These are synthesised rather than photographed — see
 * `scripts/make-backdrops.py`, which renders them from a colour ramp, fractal
 * noise and a vignette. Three reasons that matters:
 *
 *   1. They are 2–5KB each. All four together cost less than a single stock
 *      photograph, so precaching them for offline use is free.
 *   2. There is no licence attached to anything, in an app whose whole promise
 *      is that nothing leaves the device.
 *   3. They are deliberately low-contrast and soft-focus. A backdrop's job is
 *      to be the thing the book is *not*; detail behind a page competes with
 *      the text in front of it.
 *
 * `custom` is absent from this list on purpose: it has no bundled URL, because
 * its image comes out of IndexedDB at runtime. See `useBackdrop`.
 */
export interface BackdropPreset {
  id: Exclude<BackdropId, 'custom'>
  label: string
  hint: string
  /** Null for `none`, which is the paper mode's flat ground colour. */
  url: string | null
  /** Veil that suits this surface, applied when the reader first picks it. */
  dim: number
}

export const BACKDROPS: BackdropPreset[] = [
  { id: 'none', label: 'Plain', hint: 'Theme colour', url: null, dim: 0 },
  { id: 'walnut', label: 'Walnut', hint: 'Oiled wood', url: walnutUrl, dim: 0.15 },
  { id: 'linen', label: 'Linen', hint: 'Pale cloth', url: linenUrl, dim: 0.1 },
  { id: 'slate', label: 'Slate', hint: 'Cool stone', url: slateUrl, dim: 0.1 },
  { id: 'dusk', label: 'Dusk', hint: 'Night indigo', url: duskUrl, dim: 0.12 },
]

export const DEFAULT_BACKDROP: BackdropId = 'walnut'

export function backdropPreset(id: BackdropId): BackdropPreset | null {
  return BACKDROPS.find((b) => b.id === id) ?? null
}

/** Largest custom backdrop accepted, before it is downscaled. */
export const MAX_BACKDROP_BYTES = 12 * 1024 * 1024

/**
 * Longest edge a stored custom backdrop is reduced to.
 *
 * A phone camera roll photo is 4000px across and 6MB. Behind a book, at the
 * size of a browser window, none of that survives being drawn — but all of it
 * survives sitting in IndexedDB next to the reader's library, and all of it has
 * to be decoded on every single visit to the reader. Downscaling on import is
 * the difference between a backdrop costing 40KB and costing 6MB forever.
 */
export const BACKDROP_MAX_EDGE = 2000

/**
 * Prepares an image the reader picked for storage: downscaled, re-encoded, and
 * stripped of everything a JPEG carries that we have no business keeping —
 * EXIF included, which is where the GPS coordinates of someone's home live.
 *
 * Re-encoding through a canvas is what strips it: the canvas only ever receives
 * pixels, so nothing else can survive the round trip.
 */
export async function prepareBackdrop(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, BACKDROP_MAX_EDGE / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('no 2d context')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, 0, 0, width, height)

    const blob = await new Promise<Blob | null>((resolve) => {
      // WebP where it is supported, JPEG otherwise; `toBlob` hands back a PNG
      // if it does not recognise the type, which for a photograph is many
      // times larger than either.
      canvas.toBlob((b) => resolve(b), 'image/webp', 0.86)
    })
    if (blob && blob.type === 'image/webp') return blob

    const jpeg = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.86)
    })
    if (jpeg) return jpeg
    throw new Error('could not encode image')
  } finally {
    bitmap.close()
  }
}
