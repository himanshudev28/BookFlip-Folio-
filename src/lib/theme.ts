import type { ThemeMode } from '@/types'

const STORAGE_KEY = 'folio.theme'

/**
 * Theme is mirrored into localStorage (not IndexedDB) purely so the inline
 * script in index.html can apply it before first paint. IndexedDB remains the
 * source of truth for the user's *preference*; this is a paint-time cache.
 */
export function readCachedTheme(): ThemeMode {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    return v === 'light' || v === 'dark' || v === 'system' ? v : 'system'
  } catch {
    return 'system'
  }
}

export function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function applyTheme(mode: ThemeMode): void {
  document.documentElement.dataset.theme = resolveTheme(mode)
  try {
    localStorage.setItem(STORAGE_KEY, mode)
  } catch {
    /* private mode — the app still works, it just re-resolves each load */
  }
}

/** Keeps `system` in sync when the OS flips at sunset. */
export function watchSystemTheme(onChange: () => void): () => void {
  const mq = window.matchMedia('(prefers-color-scheme: dark)')
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}
