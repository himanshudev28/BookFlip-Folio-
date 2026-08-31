import { useState } from 'react'
import { clothFor } from '@/lib/covers'
import { cn } from '@/lib/cn'

/**
 * Cover for a search result.
 *
 * Open Library's cover URLs 404 or return a 1px placeholder often enough that
 * a plain <img> leaves broken frames across the grid. Failures fall back to the
 * same generated cloth binding the shelf uses, so a result always looks like a
 * book.
 */
export function DiscoveredCover({
  title,
  authors,
  coverUrl,
  className,
}: {
  title: string
  authors: string[]
  coverUrl: string | null
  className?: string
}) {
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const cloth = clothFor(title + (authors[0] ?? ''))

  return (
    <div className={cn('relative aspect-[2/3] overflow-hidden rounded-[2px_3px_3px_2px] bg-[var(--surface-sunken)]', className)}>
      {coverUrl && !failed ? (
        <>
          {!loaded && <div className="absolute inset-0 animate-pulse bg-[var(--surface-sunken)]" />}
          <img
            src={coverUrl}
            alt=""
            loading="lazy"
            decoding="async"
            onLoad={(e) => {
              // Open Library serves a 1×1 gif when it has no art on file.
              if (e.currentTarget.naturalWidth < 10) setFailed(true)
              else setLoaded(true)
            }}
            onError={() => setFailed(true)}
            className={cn(
              'h-full w-full object-cover transition-opacity duration-500',
              loaded ? 'opacity-100' : 'opacity-0',
            )}
          />
        </>
      ) : (
        <div
          className="grain flex h-full w-full flex-col justify-center px-[10%] text-center"
          style={{
            background: `linear-gradient(158deg, ${cloth.base} 0%, ${cloth.deep} 100%)`,
            containerType: 'inline-size',
          }}
        >
          <span
            className="font-display leading-[1.15]"
            style={{ color: cloth.foil, fontSize: 'clamp(0.6rem, 10cqw, 1.1rem)' }}
          >
            {title}
          </span>
        </div>
      )}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-0 w-[10%]"
        style={{ background: 'linear-gradient(to right, rgb(0 0 0 / 0.26), rgb(0 0 0 / 0) 70%)' }}
      />
    </div>
  )
}
