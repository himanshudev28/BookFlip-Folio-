import { useEffect, useState } from 'react'
import { isOnline, subscribeConnectivity } from '@/lib/connectivity'

/**
 * Connection state, as judged by `src/lib/connectivity.ts` — the browser's own
 * flag plus whether requests are actually succeeding.
 *
 * Used only to decide whether to show a quiet marker. It never gates reading:
 * being offline is a supported way to use Folio, not an error.
 */
export function useOnline(): boolean {
  const [online, setOnline] = useState(isOnline)

  useEffect(() => {
    setOnline(isOnline())
    return subscribeConnectivity(setOnline)
  }, [])

  return online
}
