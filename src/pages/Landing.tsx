import { useRef, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { motion, useScroll, useTransform } from 'motion/react'
import { HeroBook } from '@/components/landing/HeroBook'
import { DevicesScene, PrivacyScene, ReaderScene, ShelfScene } from '@/components/landing/Scenes'
import { Wordmark } from '@/components/ui/Wordmark'
import { Button } from '@/components/ui/Button'
import { useCursorParallax } from '@/hooks/useCursorParallax'
import { useBooks } from '@/hooks/useBooks'

/**
 * The landing page (spec §2, §3).
 *
 * A different world from the app: full-bleed, scroll-choreographed, quiet.
 * The through-line is one object — a book — shown closed, then opened, then on
 * a shelf, then being read, then kept safe, then everywhere.
 *
 * Every animation is driven by scroll position rather than by timers, so the
 * visitor is always in control of the pace, nothing plays off-screen, and the
 * whole page is inert when reduced motion is requested.
 */
export function LandingPage() {
  const { x, y, reduced } = useCursorParallax()
  const heroRef = useRef<HTMLDivElement>(null)
  const books = useBooks()
  const hasLibrary = (books?.length ?? 0) > 0

  // 'end end' — not 'end start'. A sticky child unpins when the section's
  // bottom reaches the viewport's bottom, so measuring all the way to
  // 'end start' would let the animation keep running for another full
  // viewport after the book had already scrolled away, and the book would be
  // caught half-open and clipped at the top of the screen.
  const { scrollYProgress: heroProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end end'],
  })
  const bookOpen = useTransform(heroProgress, [0.12, 0.88], [0, 1])
  const copyFade = useTransform(heroProgress, [0, 0.4], [1, 0])
  const copyLift = useTransform(heroProgress, [0, 0.55], [0, -60])

  return (
    <div className="min-h-dvh bg-[var(--ground)]">
      <header className="fixed inset-x-0 top-0 z-40 flex items-center justify-between px-6 py-5 md:px-10">
        <Wordmark />
        <Link to="/library">
          <Button variant="ghost" size="sm">
            {hasLibrary ? 'Your library' : 'Open the app'}
          </Button>
        </Link>
      </header>

      {/* ---- Hero ------------------------------------------------------- */}
      <section ref={heroRef} className="relative h-[220vh]">
        <div className="sticky top-0 flex h-dvh flex-col items-center justify-center overflow-hidden px-6">
          <motion.div
            className="mb-10 text-center md:mb-12"
            style={{ opacity: reduced ? 1 : copyFade, y: reduced ? 0 : copyLift }}
          >
            <h1 className="text-display-lg leading-[0.95] tracking-[-0.02em]">
              Your library.
              <br />
              <span className="italic text-ink-secondary">A little more alive.</span>
            </h1>
            <p className="mx-auto mt-5 max-w-[42ch] text-[0.9375rem] leading-relaxed text-ink-muted">
              Read your PDFs like books. Keep them close, private, and available offline.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link to="/library">
                <Button variant="primary" size="lg">
                  Open your library
                </Button>
              </Link>
              <Link to="/discover">
                <Button variant="secondary" size="lg">
                  Discover books
                </Button>
              </Link>
            </div>
          </motion.div>

          <HeroBook px={x} py={y} open={bookOpen} reduced={reduced} />

          {!reduced && (
            <motion.span
              className="absolute bottom-5 font-ui text-[0.625rem] uppercase tracking-[0.16em] text-ink-faint"
              animate={{ opacity: [0.35, 1, 0.35], y: [0, 4, 0] }}
              transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
            >
              scroll
            </motion.span>
          )}
        </div>
      </section>

      {/* ---- Sections --------------------------------------------------- */}
      <Section
        eyebrow="Your books, your space"
        headline="A shelf that knows your hand."
        body="Covers pulled from the pages themselves. Books that lift when you reach for them, and sit exactly where you left them."
      >
        <ShelfScene px={x} reduced={reduced} />
      </Section>

      <Section
        eyebrow="Reading should feel physical"
        headline="Pages that turn, not slide."
        body="A sheet lifts from the spine, bends as it travels, and settles on the other side. Underline a passage, fold a corner, pick it up tomorrow."
      >
        <ReaderScene reduced={reduced} />
      </Section>

      <Section
        eyebrow="Private by default"
        headline="Your books stay on your device."
        body="PDFs you add are stored in this browser's own storage. They are never uploaded to a server, because there is no server to upload them to."
      >
        <PrivacyScene reduced={reduced} />
      </Section>

      <Section
        eyebrow="Read anywhere"
        headline="Install it. Then unplug."
        body="Folio installs like a native app and works with no connection at all. Each device keeps its own library — nothing is synced, and nothing is watching."
      >
        <DevicesScene px={x} reduced={reduced} />
      </Section>

      {/* ---- Final CTA -------------------------------------------------- */}
      <section className="flex flex-col items-center justify-center px-6 py-32 text-center md:py-44">
        <OpenBookMark />
        <h2 className="mt-12 text-display-lg leading-[0.98] tracking-[-0.02em]">Start your library.</h2>
        <p className="mt-4 max-w-[38ch] text-[0.9375rem] leading-relaxed text-ink-muted">
          One PDF is enough to begin. It stays on this device.
        </p>
        <Link to="/library" className="mt-8">
          <Button variant="primary" size="lg">
            Add your first book
          </Button>
        </Link>
      </section>

      <footer className="border-t border-[var(--rule)] px-6 py-8 md:px-10">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-4">
          <Wordmark size="sm" to="/" />
          <p className="text-[0.75rem] text-ink-faint">
            Local-first. No account, no server, no tracking.
          </p>
        </div>
      </footer>
    </div>
  )
}

/**
 * One scrolling section. The copy rises slightly as it enters, and the scene
 * settles a beat after it — a small stagger that gives the page a cadence
 * without anything moving very much.
 */
function Section({
  eyebrow,
  headline,
  body,
  children,
}: {
  eyebrow: string
  headline: string
  body: string
  children: ReactNode
}) {
  return (
    <section className="px-6 py-20 md:px-10 md:py-28">
      <div className="mx-auto max-w-[1180px]">
        <motion.div
          className="mx-auto mb-12 max-w-[54ch] text-center"
          initial={{ opacity: 0, y: 26 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-15%' }}
          transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
        >
          <p className="mb-4 font-ui text-[0.625rem] uppercase tracking-[0.16em] text-ink-faint">
            {eyebrow}
          </p>
          <h2 className="text-display leading-[1.06] tracking-[-0.015em]">{headline}</h2>
          <p className="mt-4 text-[0.9375rem] leading-relaxed text-ink-muted">{body}</p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 34 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-10%' }}
          transition={{ duration: 0.9, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
        >
          {children}
        </motion.div>
      </div>
    </section>
  )
}

/** A small open book for the closing call to action. */
function OpenBookMark() {
  return (
    <div className="flex" style={{ perspective: 900 }}>
      {[-1, 1].map((side) => (
        <div
          key={side}
          className="h-[110px] w-[86px] bg-[var(--paper)] p-3"
          style={{
            transform: `rotateY(${side * 17}deg)`,
            transformOrigin: side < 0 ? 'right center' : 'left center',
            borderRadius: side < 0 ? '3px 0 0 3px' : '0 3px 3px 0',
            boxShadow: '0 8px 22px rgb(var(--shadow-color) / 0.2)',
          }}
        >
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="mb-2 h-[3px] rounded-full bg-[var(--ink)]"
              style={{ opacity: 0.13, width: `${64 + ((i * 33) % 30)}%` }}
            />
          ))}
        </div>
      ))}
    </div>
  )
}
