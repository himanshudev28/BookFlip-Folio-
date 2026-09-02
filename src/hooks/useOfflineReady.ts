import { useEffect, useState } from 'react'

/**
 * `unsupported` — no service worker in this browser (or a private window that
 * disables them), so nothing has been cached and the app needs the network.
 * `caching` — registered but not yet in control; the first visit, mid-download.
 * `ready` — a worker is active and controlling the page: everything the reader
 * needs is on the device and the connection can go.
 */
export type OfflineState = 'unknown' | 'unsupported' | 'caching' | 'ready'

/**
 * Whether the app can actually survive the Wi-Fi being switched off (spec §18).
 *
 * Worth stating out loud rather than leaving as an implementation detail. The
 * offline promise is the reason to install this thing, and "it should work"
 * is not something a reader can act on — knowing whether the download has
 * finished before they get on a plane is.
 *
 * Judged by whether a worker is active and controlling this page, not by
 * whether one is registered. A registered-but-waiting worker has precached
 * nothing the current page can use, and reporting that as ready is the kind of
 * confident wrong answer that gets found out at thirty thousand feet.
 */
export function useOfflineReady(): OfflineState {
  const [state, setState] = useState<OfflineState>('unknown')

  useEffect(() => {
    if (!('serviceWorker' in navigator)) {
      setState('unsupported')
      return
    }

    let cancelled = false
    const check = () => {
      void navigator.serviceWorker.getRegistration().then((registration) => {
        if (cancelled) return
        if (!registration) {
          // In development there is deliberately no service worker at all —
          // see the note in vite.config.ts. That is not a broken install.
          setState(import.meta.env.DEV ? 'unsupported' : 'caching')
          return
        }
        setState(registration.active && navigator.serviceWorker.controller ? 'ready' : 'caching')
      })
    }

    check()
    navigator.serviceWorker.addEventListener('controllerchange', check)
    void navigator.serviceWorker.ready.then(check)

    // The first visit finishes caching a moment after the page settles, and
    // nothing fires to say so — without a poll the panel would sit on
    // "preparing" until the reader thought to reload. It stops once the answer
    // is `ready`, which it then stays.
    const timer = state === 'ready' ? null : window.setInterval(check, 2000)

    return () => {
      cancelled = true
      if (timer !== null) window.clearInterval(timer)
      navigator.serviceWorker.removeEventListener('controllerchange', check)
    }
  }, [state])

  return state
}
