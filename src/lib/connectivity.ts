/**
 * Connectivity, judged by evidence rather than by `navigator.onLine`.
 *
 * `navigator.onLine` only reports whether the machine has a network interface
 * attached. It is `true` behind a captive portal, on dead Wi-Fi, and — as this
 * app's own offline testing showed — in a browser whose network stack has been
 * disabled underneath it. Trusting it alone makes the app claim to be online
 * while every request is failing.
 *
 * So: a `false` from the browser is believed immediately (it is reliable in
 * that direction), and beyond that we listen to what actually happens to
 * requests. One failed fetch marks us offline; one success clears it.
 */

type Listener = (online: boolean) => void

const listeners = new Set<Listener>()
let failing = false

function browserSaysOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine
}

export function isOnline(): boolean {
  return browserSaysOnline() && !failing
}

function emit(): void {
  const state = isOnline()
  for (const l of listeners) l(state)
}

/** A request could not reach the network at all (a fetch TypeError, not a 4xx). */
export function reportNetworkFailure(): void {
  if (failing) return
  failing = true
  emit()
}

/** A request completed, whatever its status — the network is evidently reachable. */
export function reportNetworkSuccess(): void {
  if (!failing) return
  failing = false
  emit()
}

export function subscribeConnectivity(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    // The interface came back; give requests the benefit of the doubt again.
    failing = false
    emit()
  })
  window.addEventListener('offline', emit)
}
