import { useCallback, useEffect, useState } from 'react'
import { settingsRepo } from '@/lib/db'
import { useSettings } from '@/hooks/useSettings'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/**
 * Install-to-home-screen, offered once and then left alone (spec §7).
 *
 * The browser fires `beforeinstallprompt` only when the app actually qualifies
 * and has not been installed, so there is no need to guess at installed state.
 * Dismissal is recorded in IndexedDB rather than in memory, because a prompt
 * that returns on every reload is the thing the spec explicitly forbids.
 */
export function useInstallPrompt() {
  const settings = useSettings()
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null)
  const [installed, setInstalled] = useState(false)

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault() // stop Chrome's own mini-infobar
      setDeferred(e as BeforeInstallPromptEvent)
    }
    const onInstalled = () => {
      setInstalled(true)
      setDeferred(null)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const install = useCallback(async () => {
    if (!deferred) return
    await deferred.prompt()
    const { outcome } = await deferred.userChoice
    setDeferred(null)
    if (outcome === 'dismissed') await settingsRepo.update({ installPromptDismissedAt: Date.now() })
  }, [deferred])

  const dismiss = useCallback(async () => {
    setDeferred(null)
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
