import { memo } from 'react'
import { useObjectUrl } from '@/hooks/useObjectUrl'
import { clothFor, spineThickness } from '@/lib/covers'
import { cn } from '@/lib/cn'

interface BookCoverProps {
  title: string
  author: string
  cover: Blob | null
  pageCount: number
  className?: string
  /** Suppresses the page block + spine for contexts that need a flat image. */
  flat?: boolean
  /**
   * Marks this element as *the* on-screen cover for a book, so the open
   * transition can find where it is without every surface that draws a book
   * having to know that a transition exists. See `coverRect`.
   */
  bookId?: string
}

/**
 * A book rendered as a physical object rather than a card.
 *
 * Three things do the work: a spine gradient down the binding edge, a page
 * block whose thickness comes from the real page count, and a cover face that
 * sits fractionally proud of both. Together they read as an object with mass —
 * which is the entire point of the brief (spec §5: "Do NOT use generic
 * rectangular cards").
 */
export const BookCover = memo(function BookCover({
  title,
  author,
  cover,
  pageCount,
  className,
  flat = false,
  bookId,
}: BookCoverProps) {
  const url = useObjectUrl(cover)
  const cloth = clothFor(title + author)
  const thickness = spineThickness(pageCount)

  return (
    <div
      data-book-cover={bookId}
      className={cn('relative aspect-[2/3] select-none', className)}
      style={{ ['--thickness' as string]: `${thickness}%` }}
    >
      {/* Page block — the stack of leaves seen edge-on, behind the cover. */}
      {!flat && (
        <div
          aria-hidden
          className="absolute inset-y-[1.5%] right-0 translate-x-[58%] rounded-r-[1px]"
          style={{
            // A percentage of the cover's width, so a fat book stays fat at any
            // card size. The translate is a percentage of the block's own
            // width, which keeps the same fraction of it tucked under the board.
            width: 'var(--thickness)',
            background:
              'repeating-linear-gradient(to right, #e8ded0 0px, #e8ded0 1px, #cec2ad 1px, #cec2ad 2px)',
            // Darkest where the cover meets it, so the block reads as tucked
            // under the board rather than floating beside it.
            boxShadow: 'inset 3px 0 4px rgb(0 0 0 / 0.28), inset -2px 0 3px rgb(0 0 0 / 0.22)',
          }}
        />
      )}

      {/* Cover face */}
      <div
        className="relative h-full w-full overflow-hidden rounded-[2px_4px_4px_2px] bg-[var(--surface-sunken)]"
        style={flat ? undefined : { boxShadow: '1px 0 2px rgb(0 0 0 / 0.22)' }}
      >
        {url ? (
          <img
            src={url}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
            draggable={false}
          />
        ) : (
          <GeneratedCover title={title} author={author} cloth={cloth} />
        )}

        {!flat && (
          <>
            {/* Binding edge: the crease where the cover wraps the spine. */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 left-0 w-[11%]"
              style={{
                background:
                  'linear-gradient(to right, rgb(0 0 0 / 0.30) 0%, rgb(0 0 0 / 0.13) 22%, rgb(0 0 0 / 0) 58%, rgb(255 255 255 / 0.07) 74%, rgb(0 0 0 / 0) 100%)',
              }}
            />
            {/* A single specular sweep. One, not a glass pile-up. */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(103deg, rgb(255 255 255 / 0.11) 0%, rgb(255 255 255 / 0) 34%, rgb(0 0 0 / 0.05) 100%)',
              }}
            />
          </>
        )}
      </div>
    </div>
  )
})

function GeneratedCover({ title, author, cloth }: { title: string; author: string; cloth: ReturnType<typeof clothFor> }) {
  return (
    <div
      className="grain relative flex h-full w-full flex-col justify-between overflow-hidden px-[11%] py-[13%] text-center"
      style={{
        background: `linear-gradient(158deg, ${cloth.base} 0%, ${cloth.deep} 100%)`,
        containerType: 'inline-size',
      }}
    >
      {/* Blind-stamped rule, the way a cloth binding is actually decorated. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-[7%] rounded-[1px]"
        style={{ border: `1px solid ${cloth.foil}38` }}
      />
      <div className="relative flex flex-1 items-center justify-center">
        <span
          className="font-display leading-[1.12] tracking-[-0.01em] text-balance"
          style={{
            color: cloth.foil,
            fontSize: 'clamp(0.7rem, 11cqw, 1.6rem)',
          }}
        >
          {title}
        </span>
      </div>
      {author && (
        <span
          className="relative truncate font-ui uppercase tracking-[0.14em]"
          style={{ color: `${cloth.foil}b0`, fontSize: 'clamp(0.4rem, 4.5cqw, 0.6rem)' }}
        >
          {author}
        </span>
      )}
    </div>
  )
}
