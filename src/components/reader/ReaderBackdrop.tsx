/**
 * The surface the book rests on.
 *
 * Three layers, and each one is doing a job:
 *
 *   1. the image, `cover`-scaled and centred, so no aspect ratio ever letterboxes;
 *   2. a veil of the ground colour at `dim`, which is the dial that lets an
 *      over-busy photograph sit behind a page without fighting it;
 *   3. a vignette, always, because the one thing every backdrop must do is fall
 *      away at the edges so the book reads as the lit object in the room.
 *
 * It is `inert` to hit-testing and invisible to assistive technology: it is
 * scenery, and a reader tabbing through the page should never land on it.
 */
export function ReaderBackdrop({ url, dim }: { url: string | null; dim: number }) {
  if (!url) return null
  const veil = Math.min(0.92, Math.max(0, dim))

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: `url(${JSON.stringify(url)})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          // Held still while the page scrolls or the chrome slides, so the
          // desk reads as a place rather than as another moving element.
          backgroundAttachment: 'local',
        }}
      />
      <div className="absolute inset-0 bg-[var(--ground)]" style={{ opacity: veil }} />
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(120% 96% at 50% 46%, transparent 34%, rgb(var(--shadow-color) / 0.34) 100%)',
        }}
      />
    </div>
  )
}
