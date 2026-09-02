import { useCallback, useEffect, useRef, useState } from 'react'
import { searchSources } from '@/lib/discovery/sources'
import { DiscoveryError, type DiscoveredBook } from '@/lib/discovery/types'
import type { SourceId } from '@/lib/discovery/source'
import { settingsRepo } from '@/lib/db'

interface State {
  books: DiscoveredBook[]
  total: number
  loading: boolean
  error: string | null
  offline: boolean
}

const DEBOUNCE_MS = 320

/**
 * Debounced, abortable search across every enabled catalogue (spec §24).
 *
 * Every keystroke cancels the requests before it — without that, typing
 * "psychology" fires ten searches per source and the answer you see is
 * whichever happened to come back last, not the one for what you actually
 * typed.
 *
 * `sources` is passed in rather than read from settings here, so that changing
 * which catalogues are enabled re-runs the current search immediately instead
 * of waiting for the next keystroke to notice.
 */
export function useDiscovery(sources: SourceId[]) {
  const [query, setQuery] = useState('')
  const [state, setState] = useState<State>({
    books: [],
    total: 0,
    loading: false,
    error: null,
    offline: false,
  })
  const controller = useRef<AbortController | null>(null)
  const timer = useRef<number | null>(null)

  // Compared by value: settings hands back a fresh array each read, and a
  // dependency on the array identity would re-run the search on every unrelated
  // settings change.
  const sourceKey = sources.join(',')

  const run = useCallback(async (q: string) => {
    controller.current?.abort()
    const ac = new AbortController()
    controller.current = ac

    setState((s) => ({ ...s, loading: true, error: null, offline: false }))
    try {
      const result = await searchSources(q, sourceKey.split(',').filter(Boolean) as SourceId[], {
        signal: ac.signal,
      })
      if (ac.signal.aborted) return
      setState({ books: result.books, total: result.total, loading: false, error: null, offline: false })
      void settingsRepo.pushRecentSearch(q)
    } catch (err) {
      if ((err as Error).name === 'AbortError') return
      const de = err instanceof DiscoveryError ? err : null
      setState({
        books: [],
        total: 0,
        loading: false,
        error: de?.message ?? 'Something went wrong searching.',
        offline: de?.offline ?? false,
      })
    }
  }, [sourceKey])

  useEffect(() => {
    const q = query.trim()
    if (timer.current) window.clearTimeout(timer.current)

    if (!q) {
      controller.current?.abort()
      setState({ books: [], total: 0, loading: false, error: null, offline: false })
      return
    }

    timer.current = window.setTimeout(() => void run(q), DEBOUNCE_MS)
    return () => {
      if (timer.current) window.clearTimeout(timer.current)
    }
  }, [query, run])

  useEffect(() => () => controller.current?.abort(), [])

  return { query, setQuery, ...state, retry: () => void run(query.trim()) }
}
