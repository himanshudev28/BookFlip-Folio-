import { useCallback, useEffect, useRef, useState } from 'react'
import { searchBooks } from '@/lib/discovery/openLibrary'
import { DiscoveryError, type DiscoveredBook } from '@/lib/discovery/types'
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
 * Debounced, abortable Open Library search (spec §24).
 *
 * Every keystroke cancels the request before it — without that, typing
 * "psychology" fires ten searches and the answer you see is whichever happened
 * to come back last, not the one for what you actually typed.
 */
export function useDiscovery() {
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

  const run = useCallback(async (q: string) => {
    controller.current?.abort()
    const ac = new AbortController()
    controller.current = ac

    setState((s) => ({ ...s, loading: true, error: null, offline: false }))
    try {
      const result = await searchBooks(q, { signal: ac.signal })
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
  }, [])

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
