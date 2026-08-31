/**
 * The empty-shelf drawing: three ghosted book slots and a shelf rule. Drawn in
 * SVG rather than shipped as an illustration, so it inherits the theme and
 * costs nothing offline.
 */
export function ShelfOrnament() {
  return (
    <svg width="160" height="104" viewBox="0 0 160 104" fill="none" aria-hidden>
      <g stroke="var(--rule-strong)" strokeWidth="1.25" strokeLinejoin="round">
        <rect x="30.5" y="22.5" width="24" height="62" rx="1.5" strokeDasharray="3 4" />
        <rect x="62.5" y="34.5" width="20" height="50" rx="1.5" strokeDasharray="3 4" />
        <rect x="90.5" y="14.5" width="27" height="70" rx="1.5" strokeDasharray="3 4" />
      </g>
      <path d="M14 88.5H146" stroke="var(--rule-strong)" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M22 95.5H138" stroke="var(--rule)" strokeWidth="1.25" strokeLinecap="round" opacity="0.6" />
    </svg>
  )
}
