import { useCallback, useEffect, useState } from 'react'
import { settingsRepo } from '@/lib/db'
import { useSettings } from '@/hooks/useSettings'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/* ---------------------------------------------------------------------------
   The event, held once for the whole app

   `beforeinstallprompt` fires early — usually before the first paint — and it
   fires exactly once. A hook that listened for it from inside a component
   could therefore only ever be told by accident: the banner happens to be
   mounted at load and catches it, and the Settings panel, mounted three
   screens later, has already missed it and shows nothing.

   That is why this lives at module scope. The listener is attached when the
   module is first imported (the banner does that at startup), the event is
   kept, and any component that asks afterwards is handed what was caught.
--------------------------------------------------------------------------- */

let deferred: BeforeInstallPromptEvent | null = null
let installed = false

const subscribers = new Set<() => void>()

function announce(): void {
  for (const notify of subscribers) notify()
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault() // stop Chrome's own mini-infobar
    deferred = event as BeforeInstallPromptEvent
    announce()
  })
  window.addEventListener('appinstalled', () => {
    installed = true
    deferred = null
    announce()
  })
}

/**
 * Install-to-home-screen, offered once and then left alone (spec §7, §19).
 *
 * The browser fires `beforeinstallprompt` only when the app actually qualifies
 * and has not been installed, so there is no need to guess at installed state.
 * Dismissal is recorded in IndexedDB rather than in memory, because a prompt
 * that returns on every reload is the thing the spec explicitly forbids.
 *
 * Safe to call from several places at once — they all read the same event.
 */
export function useInstallPrompt() {
  const settings = useSettings()
  const [, bump] = useState(0)

  useEffect(() => {
    const notify = () => bump((n) => n + 1)
    subscribers.add(notify)
    // The event may have arrived before this component existed; re-read now.
    notify()
    return () => {
      subscribers.delete(notify)
    }
  }, [])

  const install = useCallback(async () => {
    const event = deferred
    if (!event) return
    await event.prompt()
    const { outcome } = await event.userChoice
    // Spent: the browser will not let the same event be shown twice.
    deferred = null
    announce()
    if (outcome === 'dismissed') await settingsRepo.update({ installPromptDismissedAt: Date.now() })
  }, [])

  const dismiss = useCallback(async () => {
    deferred = null
    announce()
    await settingsRepo.update({ installPromptDismissedAt: Date.now() })
  }, [])

  return {
    /** True only when the browser offered it and the user has not waved it away. */
    available: deferred !== null && !installed && settings.installPromptDismissedAt === null,
    /** True whenever installation is possible, for the Settings panel. */
    canInstall: deferred !== null && !installed,
    install,
    dismiss,
  }
}

/** Whether the app is running as an installed app rather than in a tab. */
export function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    ('standalone' in navigator && (navigator as { standalone?: boolean }).standalone === true)
  )
}

/**
 * Whether the app is running installed, as a live value.
 *
 * `isStandalone()` above is a one-shot read, which is wrong for anything
 * rendered: a reader who installs from the Settings panel stays on the page
 * they installed from, and the panel has to stop offering to install it. The
 * display-mode query changes when that happens, so this listens.
 */
export function useStandalone(): boolean {
  const [standalone, setStandalone] = useState(isStandalone)

  useEffect(() => {
    const query = window.matchMedia('(display-mode: standalone)')
    const update = () => setStandalone(isStandalone())
    query.addEventListener('change', update)
    window.addEventListener('appinstalled', update)
    return () => {
      query.removeEventListener('change', update)
      window.removeEventListener('appinstalled', update)
    }
  }, [])

  return standalone
}

/**
 * Whether this looks like an iPhone or iPad.
 *
 * Only used to decide which sentence of instructions to print. Safari never
 * fires `beforeinstallprompt`, so without this the panel can only say "your
 * browser has not offered it", which is true and useless — the reader is
 * standing in front of a browser that installs apps perfectly well through a
 * menu they have not been told about.
 *
 * iPadOS reports itself as a Mac, so the touch check is doing real work here.
 */
export function isIOS(): boolean {
  if (typeof navigator === 'undefined') return false
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  )
}
