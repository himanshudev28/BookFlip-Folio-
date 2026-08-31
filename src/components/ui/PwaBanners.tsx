import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Download, RefreshCw, WifiOff, X } from 'lucide-react'
import { Button } from './Button'
import { useInstallPrompt } from '@/lib/pwa/useInstallPrompt'
import { useOnline } from '@/hooks/useOnline'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { maybe, settle } from '@/lib/motion'

/**
 * The three things the app occasionally needs to say about itself: that it can
 * be installed, that a new version is ready, and that the network has gone.
 *
 * All three are deliberately small, bottom-anchored and dismissible. None of
 * them ever blocks reading — being offline is a supported way to use Folio,
 * not an error state.
 */
export function PwaBanners() {
  const reduced = useReducedMotion()
  const online = useOnline()
  const { available, install, dismiss } = useInstallPrompt()
  const [showOffline, setShowOffline] = useState(false)

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError: (err) => console.error('service worker registration failed', err),
  })

  // Let the marker linger a moment after coming back, so a flaky connection
  // does not make it strobe.
  useEffect(() => {
    if (!online) {
      setShowOffline(true)
      return
    }
    const t = window.setTimeout(() => setShowOffline(false), 1600)
    return () => window.clearTimeout(t)
  }, [online])

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[90] flex flex-col items-center gap-2 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] md:items-end md:pb-4">
      <AnimatePresence>
        {showOffline && (
          <motion.div
            key="offline"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 14 }}
            animate={{ opacity: online ? 0.6 : 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
            transition={maybe(settle, reduced)}
            className="pointer-events-auto flex items-center gap-2 rounded-full border border-[var(--rule)] bg-[var(--surface-raised)] px-3.5 py-2 shadow-[var(--shadow-lift)]"
          >
            <WifiOff size={14} strokeWidth={1.7} className="text-ink-muted" />
            <span className="text-[0.75rem] text-ink-secondary">
              {online ? 'Back online' : 'Offline — your library still works'}
            </span>
          </motion.div>
        )}

        {needRefresh && (
          <motion.div
            key="update"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
            transition={maybe(settle, reduced)}
            className="pointer-events-auto flex items-center gap-3 rounded-full border border-[var(--rule)] bg-[var(--surface-raised)] py-2 pl-4 pr-2 shadow-[var(--shadow-lift)]"
          >
            <RefreshCw size={14} strokeWidth={1.7} className="text-ink-muted" />
            <span className="text-[0.75rem] text-ink-secondary">A new version is ready.</span>
            <Button size="sm" variant="primary" onClick={() => void updateServiceWorker(true)}>
              Reload
            </Button>
            <button
              onClick={() => setNeedRefresh(false)}
              aria-label="Dismiss"
              className="grid h-7 w-7 place-items-center rounded-full text-ink-faint hover:text-ink"
            >
              <X size={13} strokeWidth={1.8} />
            </button>
          </motion.div>
        )}

        {available && (
          <motion.div
            key="install"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.98 }}
            transition={maybe(settle, reduced)}
            className="pointer-events-auto flex max-w-[330px] items-start gap-3 rounded-2xl border border-[var(--rule)] bg-[var(--surface-raised)] p-4 shadow-[var(--shadow-raised)]"
          >
            <div className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[var(--accent)] text-[var(--accent-ink)]">
              <Download size={16} strokeWidth={1.8} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-display text-[1.05rem] leading-snug text-ink">Install Folio</p>
              <p className="mt-0.5 text-[0.75rem] leading-relaxed text-ink-muted">
                Keep your reading room one tap away, and read with no connection at all.
              </p>
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="primary" onClick={() => void install()}>
                  Install
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void dismiss()}>
                  Not now
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
