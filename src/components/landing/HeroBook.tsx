import { motion, useTransform, type MotionValue } from 'motion/react'

interface HeroBookProps {
  px: MotionValue<number>
  py: MotionValue<number>
  /** 0 = shut, 1 = fully open. Driven by scroll. */
  open: MotionValue<number>
  reduced: boolean
}

const W = 256
const H = 358
const THICKNESS = 40

/**
 * The book on the landing hero.
 *
 * Built as a real solid rather than a picture of one: a front board hinged at
 * the spine, a back board, the spine itself standing perpendicular between
 * them, and a block of leaves in the middle. Because all six faces exist in
 * the same 3D space, tilting the whole assembly toward the cursor moves the
 * highlights and shadows correctly — which is the thing a flat mock-up can
 * never do.
 *
 * Everything is CSS: no image assets to load, and it renders identically
 * offline.
 */
export function HeroBook({ px, py, open, reduced }: HeroBookProps) {
  // Tilt toward the cursor, plus the scroll-driven lean as the book opens.
  const tiltY = useTransform(px, [-0.5, 0.5], [16, -16])
  const tiltX = useTransform(py, [-0.5, 0.5], [-11, 13])
  const openTiltY = useTransform(open, [0, 1], [0, -14])
  const rotateY = useTransform([tiltY, openTiltY], ([a, b]: number[]) => a + b)
  const rotateX = useTransform([tiltX, open], ([a, o]: number[]) => a + (o as number) * 6)

  // The front board swings back on the spine as you scroll.
  const coverRotate = useTransform(open, [0, 1], [0, -158])
  // Leaves fan a little as the boards part.
  const leafA = useTransform(open, [0, 1], [0, -128])
  const leafB = useTransform(open, [0, 1], [0, -96])
  const leafC = useTransform(open, [0, 1], [0, -52])
  const shadowScale = useTransform(open, [0, 1], [1, 1.55])
  const shadowBlur = useTransform(open, [0, 1], [26, 40])
  // The book comes toward the reader as it opens. Once the hero copy has
  // faded there is nothing else on screen, and a small object stranded in an
  // empty field reads as timid rather than quiet.
  const scale = useTransform(open, [0, 1], [1, 1.32])

  return (
    <div style={{ perspective: 1500, perspectiveOrigin: '50% 45%' }}>
      <motion.div
        style={{
          position: 'relative',
          width: W,
          height: H,
          transformStyle: 'preserve-3d',
          rotateX: reduced ? -6 : rotateX,
          rotateY: reduced ? -18 : rotateY,
          scale: reduced ? 1 : scale,
        }}
      >
        {/* Back board */}
        <Board style={{ transform: `translateZ(${-THICKNESS / 2}px)` }} />

        {/* Spine, standing perpendicular between the boards */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: THICKNESS,
            height: H,
            transformOrigin: 'left center',
            transform: `rotateY(-90deg) translateX(${-THICKNESS / 2}px)`,
            background: 'linear-gradient(to right, #4c1c22 0%, #6d2b32 42%, #7d323a 62%, #52212a 100%)',
            borderRadius: '2px',
            boxShadow: 'inset 0 0 26px rgb(0 0 0 / 0.4)',
          }}
        >
          {/* Raised bands, the way a bound spine is actually built up */}
          {[0.2, 0.42, 0.64, 0.86].map((t) => (
            <span
              key={t}
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: `${t * 100}%`,
                height: 5,
                background: 'linear-gradient(to bottom, rgb(255 255 255 / 0.11), rgb(0 0 0 / 0.26))',
              }}
            />
          ))}
          <span
            style={{
              position: 'absolute',
              inset: '30% 6px auto',
              textAlign: 'center',
              fontFamily: 'var(--font-display)',
              fontSize: 12,
              letterSpacing: '0.04em',
              color: '#e6cfa8',
              writingMode: 'vertical-rl',
              margin: '0 auto',
            }}
          >
            Folio
          </span>
        </div>

        {/* The block of leaves */}
        {[
          { z: -14, r: leafA, tint: '#fbf7ee' },
          { z: -8, r: leafB, tint: '#f7f2e6' },
          { z: -2, r: leafC, tint: '#f3ecdd' },
        ].map((leaf, i) => (
          <motion.div
            key={i}
            style={{
              position: 'absolute',
              left: 4,
              top: 5,
              width: W - 10,
              height: H - 10,
              transformOrigin: 'left center',
              transformStyle: 'preserve-3d',
              transform: `translateZ(${leaf.z}px)`,
              rotateY: reduced ? 0 : leaf.r,
              background: leaf.tint,
              borderRadius: '1px 3px 3px 1px',
              boxShadow: '0 1px 2px rgb(0 0 0 / 0.16)',
              backfaceVisibility: 'hidden',
            }}
          >
            {/* Ruled lines, faint enough to read as text rather than as a table */}
            <div
              style={{
                position: 'absolute',
                inset: '14% 12% 16%',
                background:
                  'repeating-linear-gradient(to bottom, rgb(40 32 22 / 0.14) 0 1px, transparent 1px 13px)',
                opacity: 0.55,
              }}
            />
          </motion.div>
        ))}

        {/* Fore edge — the page block seen from the outside */}
        <div
          style={{
            position: 'absolute',
            right: -1,
            top: 6,
            width: THICKNESS - 12,
            height: H - 12,
            transformOrigin: 'right center',
            transform: `rotateY(90deg) translateX(${(THICKNESS - 12) / 2}px)`,
            background:
              'repeating-linear-gradient(to right, #efe7d8 0 1px, #d9cfbc 1px 2px)',
            boxShadow: 'inset 0 0 12px rgb(0 0 0 / 0.2)',
          }}
        />

        {/* Front board, hinged at the spine */}
        <motion.div
          style={{
            position: 'absolute',
            inset: 0,
            transformOrigin: 'left center',
            transformStyle: 'preserve-3d',
            transform: `translateZ(${THICKNESS / 2}px)`,
            rotateY: reduced ? 0 : coverRotate,
          }}
        >
          <Board front />
        </motion.div>

        {/* The shadow it casts on the desk */}
        <motion.div
          style={{
            position: 'absolute',
            left: '-12%',
            right: '-12%',
            bottom: -46,
            height: 44,
            borderRadius: '50%',
            background: 'rgb(var(--shadow-color) / 0.36)',
            transform: 'rotateX(84deg) translateZ(-30px)',
            scaleX: reduced ? 1 : shadowScale,
            filter: useTransform(shadowBlur, (b) => `blur(${b}px)`),
          }}
        />
      </motion.div>
    </div>
  )
}

function Board({ front = false, style }: { front?: boolean; style?: React.CSSProperties }) {
  return (
    <div
      className="grain"
      style={{
        position: 'absolute',
        inset: 0,
        borderRadius: front ? '2px 5px 5px 2px' : '2px 4px 4px 2px',
        background: 'linear-gradient(152deg, #7d323a 0%, #6d2b32 46%, #4c1c22 100%)',
        boxShadow: front
          ? 'inset 0 0 60px rgb(0 0 0 / 0.28), 0 1px 0 rgb(255 255 255 / 0.06)'
          : 'inset 0 0 50px rgb(0 0 0 / 0.4)',
        backfaceVisibility: 'hidden',
        ...style,
      }}
    >
      {front && (
        <>
          {/* Blind-stamped double rule */}
          <span
            style={{
              position: 'absolute',
              inset: 22,
              border: '1px solid rgb(230 207 168 / 0.3)',
              borderRadius: 2,
            }}
          />
          <span
            style={{
              position: 'absolute',
              inset: 27,
              border: '1px solid rgb(230 207 168 / 0.14)',
              borderRadius: 1,
            }}
          />
          <span
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: '43%',
              textAlign: 'center',
              fontFamily: 'var(--font-display)',
              fontSize: 34,
              letterSpacing: '-0.01em',
              color: '#e6cfa8',
            }}
          >
            Folio
          </span>
          {/* The crease where the board wraps the spine */}
          <span
            style={{
              position: 'absolute',
              insetBlock: 0,
              left: 0,
              width: 16,
              background: 'linear-gradient(to right, rgb(0 0 0 / 0.34), transparent)',
            }}
          />
        </>
      )}
    </div>
  )
}
