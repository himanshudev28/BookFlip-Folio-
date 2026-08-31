/**
 * The shelf the books stand on.
 *
 * Rendered per card rather than per row, then widened by half the grid gutter
 * on each side so adjacent ledges meet and read as one continuous plank across
 * the row. A grid row does not expose itself as an element, so this is the only
 * way to get a real shelf out of a responsive `grid` without hard-coding the
 * column count at every breakpoint.
 *
 * Three parts, which is what makes it read as wood rather than a border:
 * the front edge catching light, the body of the plank, and the shadow it
 * throws onto the wall below.
 */
export function ShelfLedge() {
  return (
    <div aria-hidden className="pointer-events-none relative -mx-2.5 mt-0 md:-mx-3.5">
      {/* Lit front edge of the plank */}
      <div className="h-px w-full bg-[var(--rule-strong)]" />
      {/* The plank itself, seen almost edge-on */}
      <div
        className="h-[5px] w-full"
        style={{
          background:
            'linear-gradient(to bottom, rgb(var(--shadow-color) / 0.07) 0%, rgb(var(--shadow-color) / 0.02) 60%, transparent 100%)',
        }}
      />
      {/* Cast shadow under the shelf, fading at the ends so the plank does not
          look like it terminates in mid-air. */}
      <div
        className="absolute inset-x-0 top-[6px] h-2.5"
        style={{
          background:
            'radial-gradient(120% 100% at 50% 0%, rgb(var(--shadow-color) / 0.13) 0%, transparent 72%)',
        }}
      />
    </div>
  )
}
