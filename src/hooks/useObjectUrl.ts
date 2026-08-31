import { useEffect, useState } from 'react'
import { acquireObjectUrl, releaseObjectUrl } from '@/lib/storage/objectUrls'

/**
 * Turns a Blob into a URL for the lifetime of the component, releasing the
 * shared refcount on unmount. Returns null for a missing blob so callers can
 * render a generated cover instead.
 */
export function useObjectUrl(blob: Blob | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!blob) {
      setUrl(null)
      return
    }
    setUrl(acquireObjectUrl(blob))
    return () => releaseObjectUrl(blob)
  }, [blob])

  return url
}
