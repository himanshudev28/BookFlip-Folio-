import { useRef } from 'react'
import { motion, useScroll, useTransform, type MotionValue } from 'motion/react'
import { clothFor } from '@/lib/covers'

/* ---------------------------------------------------------------------------
   Section 2 — Your books, your space
--------------------------------------------------------------------------- */

const SHELF = [
  'Middlemarch', 'The Waves', 'Ficciones', 'Silent Spring', 'Notes on Grief',
  'The Peregrine', 'Invisible Cities', 'Gödel, Escher, Bach', 'Winter Notes',
]

/**
 * A shelf whose books lean toward the cursor.
 *
 * Each book's response is scaled by how near the pointer is to it, so the
 * shelf reacts locally — like running a hand along real spines — rather than
 * the whole row tilting as one slab.
 */
export function ShelfScene({ px, reduced }: { px: MotionValue<number>; reduced: boolean }) {
  return (
    <div className="flex items-end justify-center gap-[3px] px-4" style={{ perspective: 1100 }}>
      {SHELF.map((title, i) => (
        <Spine key={title} title={title} index={i} count={SHELF.length} px={px} reduced={reduced} />
      ))}
    </div>
  )
}

function Spine({
  title,
  index,
  count,
  px,
  reduced,
}: {
  title: string
  index: number
  count: number
  px: MotionValue<number>
  reduced: boolean
}) {
  const cloth = clothFor(title)
  // Where this book sits along the shelf, in the same −0.5…0.5 space as px.
  const home = (index + 0.5) / count - 0.5
  const height = 200 + ((index * 37) % 78)
  const width = 30 + ((index * 23) % 22)

  const lean = useTransform(px, (p) => {
    const distance = Math.abs(p - home)
    // Falls off quickly, so only the two or three books under the cursor move.
    const influence = Math.max(0, 1 - distance * 5.5)
    return (p - home > 0 ? -1 : 1) * influence * 7
  })
  const lift = useTransform(px, (p) => -Math.max(0, 1 - Math.abs(p - home) * 5.5) * 12)

  return (
    <motion.div
      style={{
        width,
        height,
        transformOrigin: 'bottom center',
        rotate: reduced ? 0 : lean,
        y: reduced ? 0 : lift,
        background: `linear-gradient(to right, ${cloth.deep} 0%, ${cloth.base} 22%, ${cloth.base} 74%, ${cloth.deep} 100%)`,
        borderRadius: '2px 2px 1px 1px',
        boxShadow: '0 2px 6px rgb(var(--shadow-color) / 0.3)',
      }}
      className="grain relative shrink-0"
    >
      {[0.16, 0.84].map((t) => (
        <span
          key={t}
          className="absolute inset-x-1"
          style={{ top: `${t * 100}%`, height: 1, background: `${cloth.foil}44` }}
        />
      ))}
      <span
        className="absolute inset-x-0 font-display"
        style={{
          top: '26%',
          writingMode: 'vertical-rl',
          margin: '0 auto',
          fontSize: Math.min(12, width * 0.34),
          color: `${cloth.foil}cc`,
          letterSpacing: '0.02em',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          maxHeight: '52%',
        }}
      >
        {title}
      </span>
    </motion.div>
  )
}

/* ---------------------------------------------------------------------------
   Section 3 — Reading should feel physical
--------------------------------------------------------------------------- */

/**
 * A miniature of the reader that turns a page as the section scrolls past,
 * then lays down a highlight. Scroll-driven rather than looping, so the
 * visitor controls it and it costs nothing when off-screen.
 */
export function ReaderScene({ reduced }: { reduced: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.85', 'end 0.35'] })

  const turn = useTransform(scrollYProgress, [0.1, 0.55], [0, -168])
  const shade = useTransform(scrollYProgress, [0.1, 0.32, 0.55], [0, 0.24, 0])
  const mark = useTransform(scrollYProgress, [0.6, 0.78], [0, 1])
  const markClip = useTransform(mark, (m) => `inset(0 ${100 - m * 100}% 0 0)`)
  const ribbon = useTransform(scrollYProgress, [0.72, 0.88], [-34, 0])
  const progress = useTransform(scrollYProgress, [0.05, 0.9], [0.18, 0.71])
  const progressWidth = useTransform(progress, (p) => `${p * 100}%`)

  return (
    <div ref={ref} className="flex justify-center px-4">
      <div
        className="relative w-full max-w-[720px] rounded-lg border border-[var(--rule)] bg-[var(--surface)] p-3 shadow-[var(--shadow-raised)]"
        style={{ perspective: 1500 }}
      >
        {/* toolbar */}
        <div className="mb-3 flex items-center gap-2 px-1">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--rule-strong)]" />
          <span className="font-ui text-[0.625rem] text-ink-muted">Invisible Cities</span>
          <div className="ml-auto flex gap-1.5">
            {[0, 1, 2].map((i) => (
              <span key={i} className="h-1.5 w-1.5 rounded-full bg-[var(--rule-strong)]" />
            ))}
          </div>
        </div>

        <div className="relative flex overflow-hidden rounded-sm" style={{ transformStyle: 'preserve-3d' }}>
          <MiniPage lines={11} />
          <div className="relative flex-1">
            <MiniPage lines={9} highlight={{ clip: markClip, reduced }} />
          </div>

          {/* gutter */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-1/2 w-10 -translate-x-1/2"
            style={{
              background:
                'linear-gradient(to right, transparent, rgb(var(--shadow-color) / 0.2) 50%, transparent)',
            }}
          />

          {/* the turning sheet */}
          <motion.div
            aria-hidden
            className="absolute inset-y-0 left-1/2 w-1/2 origin-left"
            style={{ rotateY: reduced ? 0 : turn, transformStyle: 'preserve-3d', zIndex: 5 }}
          >
            <MiniPage lines={9} />
            <motion.div className="absolute inset-0 bg-[#1a1206]" style={{ opacity: reduced ? 0 : shade }} />
          </motion.div>

          {/* bookmark ribbon dropping in */}
          <motion.div
            aria-hidden
            className="absolute top-0 z-10 w-3"
            style={{ right: '14%', height: 46, y: reduced ? 0 : ribbon, background: 'var(--accent)' }}
          >
            <span
              className="absolute bottom-0 left-0 right-0"
              style={{
                height: 9,
                background: 'var(--surface)',
                clipPath: 'polygon(0 100%, 50% 40%, 100% 100%)',
              }}
            />
          </motion.div>
        </div>

        {/* progress */}
        <div className="mt-3 px-1">
          <div className="h-px w-full bg-[var(--rule-strong)]">
            <motion.div className="h-full bg-[var(--accent)]" style={{ width: progressWidth }} />
          </div>
        </div>
      </div>
    </div>
  )
}

function MiniPage({
  lines,
  highlight,
}: {
  lines: number
  highlight?: { clip: MotionValue<string>; reduced: boolean }
}) {
  return (
    <div className="relative flex-1 bg-[var(--paper)] px-5 py-5" style={{ minHeight: 250 }}>
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className="relative mb-2.5">
          <div
            className="h-[5px] rounded-full bg-[var(--ink)]"
            style={{ opacity: 0.15, width: `${72 + ((i * 29) % 26)}%` }}
          />
          {highlight && i === 3 && (
            <motion.div
              className="absolute -inset-x-1 -inset-y-1 rounded-sm"
              style={{
                background: 'var(--hl-yellow)',
                mixBlendMode: 'multiply',
                clipPath: highlight.reduced ? 'inset(0 0 0 0)' : highlight.clip,
              }}
            />
          )}
        </div>
      ))}
    </div>
  )
}

/* ---------------------------------------------------------------------------
   Section 4 — Private by default
--------------------------------------------------------------------------- */

/** A PDF drops into the device and stays there. Nothing leaves. */
export function PrivacyScene({ reduced }: { reduced: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.9', 'end 0.5'] })
  const fall = useTransform(scrollYProgress, [0.05, 0.5], [-170, 56])
  const fade = useTransform(scrollYProgress, [0.05, 0.3, 0.52], [0, 1, 1])
  const settleScale = useTransform(scrollYProgress, [0.4, 0.55], [1, 0.82])
  const lockIn = useTransform(scrollYProgress, [0.55, 0.75], [0, 1])

  return (
    <div ref={ref} className="flex justify-center">
      <div className="relative h-[380px] w-[300px]">
        {/* the falling document */}
        <motion.div
          className="absolute left-1/2 top-0 h-[116px] w-[86px] -translate-x-1/2 rounded-sm border border-[var(--rule)] bg-[var(--surface-raised)] shadow-[var(--shadow-lift)]"
          style={{
            y: reduced ? 44 : fall,
            opacity: reduced ? 1 : fade,
            scale: reduced ? 0.82 : settleScale,
          }}
        >
          <div className="space-y-1.5 p-2.5">
            {[92, 74, 84, 60].map((w, i) => (
              <div key={i} className="h-[3px] rounded-full bg-[var(--ink)]" style={{ opacity: 0.16, width: `${w}%` }} />
            ))}
          </div>
          <span className="absolute bottom-1.5 right-2 font-ui text-[0.5rem] uppercase tracking-wider text-ink-faint">
            pdf
          </span>
        </motion.div>

        {/* the device it lands in */}
        <div className="absolute bottom-0 left-1/2 h-[212px] w-[278px] -translate-x-1/2 rounded-xl border-[3px] border-[var(--ink)] bg-[var(--surface)]">
          <div className="absolute inset-x-0 top-2 mx-auto h-1 w-9 rounded-full bg-[var(--rule-strong)]" />
          <motion.div
            className="absolute inset-x-4 bottom-4 top-7 rounded-md border border-dashed border-[var(--accent)]"
            style={{ opacity: reduced ? 1 : lockIn }}
          />
          <motion.span
            className="absolute inset-x-0 bottom-6 text-center font-ui text-[0.625rem] uppercase tracking-[0.14em] text-[var(--accent)]"
            style={{ opacity: reduced ? 1 : lockIn }}
          >
            stays here
          </motion.span>
        </div>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------------------
   Section 5 — Read anywhere
--------------------------------------------------------------------------- */

/** The same local library on whichever device is to hand. No sync claimed. */
export function DevicesScene({ px, reduced }: { px: MotionValue<number>; reduced: boolean }) {
  const drift = useTransform(px, [-0.5, 0.5], [10, -10])

  return (
    <motion.div
      className="flex items-end justify-center gap-5"
      style={{ x: reduced ? 0 : drift }}
    >
      <Frame w={360} h={226} label="Desktop" pages={2} />
      <Frame w={178} h={238} label="Tablet" pages={1} />
      <Frame w={96} h={186} label="Phone" pages={1} />
    </motion.div>
  )
}

function Frame({ w, h, label, pages }: { w: number; h: number; label: string; pages: number }) {
  return (
    <div className="flex flex-col items-center gap-2.5">
      <div
        className="relative rounded-lg border-2 border-[var(--ink)] bg-[var(--surface)] p-1.5"
        style={{ width: w, height: h }}
      >
        <div className="flex h-full gap-1 overflow-hidden rounded-sm">
          {Array.from({ length: pages }).map((_, i) => (
            <div key={i} className="flex-1 space-y-1.5 bg-[var(--paper)] p-2">
              {Array.from({ length: Math.round(h / 24) }).map((__, j) => (
                <div
                  key={j}
                  className="h-[3px] rounded-full bg-[var(--ink)]"
                  style={{ opacity: 0.14, width: `${68 + ((j * 31) % 28)}%` }}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      <span className="font-ui text-[0.625rem] uppercase tracking-[0.12em] text-ink-faint">{label}</span>
    </div>
  )
}
