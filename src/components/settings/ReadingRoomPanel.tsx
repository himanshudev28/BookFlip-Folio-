import { Check, Download, Share, WifiOff } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useOfflineReady } from '@/hooks/useOfflineReady'
import { isIOS, useInstallPrompt, useStandalone } from '@/lib/pwa/useInstallPrompt'

/**
 * What works with the connection off. Not a promise — a list.
 *
 * Being specific is the point (spec §18). "Works offline" is a claim every app
 * makes and few honour, and a reader about to get on a plane needs to know
 * whether *search* works, not whether the marketing copy says it does.
 */
const OFFLINE = [
  'Open any book and turn its pages',
  'Search inside the books you have',
  'Highlight, bookmark, and write notes',
  'Your journal and everything you have read',
]

/**
 * Reading room (spec §19).
 *
 * The browser's own install prompt is a grey bar that appears at the wrong
 * moment and says nothing about what installing is for. This says the thing
 * that is actually true — that the library comes with you and stops needing a
 * browser — and it is somewhere a reader can go and find it, rather than
 * something that has to be caught as it goes past.
 */
export function ReadingRoomPanel() {
  const { canInstall, install } = useInstallPrompt()
  const standalone = useStandalone()
  const offline = useOfflineReady()

  return (
    <div>
      {standalone ? (
        <div className="flex items-start gap-3 rounded-xl border border-[var(--rule)] bg-[var(--surface)] p-4">
          <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--accent)] text-[var(--accent-ink)]">
            <Check size={16} strokeWidth={2.4} />
          </span>
          <div>
            <p className="font-display text-[1.05rem] leading-snug text-ink">Folio is installed</p>
            <p className="mt-1 text-[0.8125rem] leading-relaxed text-ink-muted">
              You are reading in the app rather than in a browser tab. Your library lives on this
              device and comes with it.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-4 rounded-xl border border-[var(--rule)] bg-[var(--surface)] p-4">
          {/* A small book on a shelf, drawn rather than iconified — this panel
              is the one place in Settings that is making a case. */}
          <span
            aria-hidden
            className="mt-0.5 grid h-11 w-11 shrink-0 place-items-center rounded-lg"
            style={{ background: 'linear-gradient(158deg, #6d2b32 0%, #4c1c22 100%)' }}
          >
            <span className="block h-6 w-4 rounded-[1px_2px_2px_1px] bg-[#e6cfa8]/85" />
          </span>

          <div className="min-w-0 flex-1">
            <p className="font-display text-[1.05rem] leading-snug text-ink">Install this app</p>
            <p className="mt-1 max-w-[42ch] text-[0.8125rem] leading-relaxed text-ink-muted">
              Keep your library close. Read offline, without opening your browser.
            </p>

            {canInstall ? (
              <Button variant="primary" size="sm" className="mt-3.5" onClick={() => void install()}>
                <Download size={14} strokeWidth={1.8} />
                Install
              </Button>
            ) : isIOS() ? (
              <p className="mt-3 flex flex-wrap items-center gap-1.5 text-[0.75rem] leading-relaxed text-ink-secondary">
                In Safari, tap
                <span className="inline-flex items-center gap-1 rounded bg-[var(--surface-sunken)] px-1.5 py-0.5">
                  <Share size={12} strokeWidth={1.8} />
                  Share
                </span>
                then <span className="text-ink">Add to Home Screen</span>.
              </p>
            ) : (
              <p className="mt-3 text-[0.75rem] leading-relaxed text-ink-secondary">
                Your browser has not offered installation yet. In Chrome and Edge, look for the
                install icon at the right-hand end of the address bar.
              </p>
            )}
          </div>
        </div>
      )}

      {/* ---- Offline (spec §18) ---- */}
      <div className="mt-4 rounded-xl border border-[var(--rule)] bg-[var(--surface)] p-4">
        <div className="flex items-center gap-2.5">
          <WifiOff size={15} strokeWidth={1.7} className="shrink-0 text-ink-muted" />
          <p className="font-ui text-[0.8125rem] font-medium text-ink">
            {offline === 'ready'
              ? 'Ready to read offline'
              : offline === 'caching'
                ? 'Getting ready to read offline'
                : offline === 'unsupported'
                  ? 'Offline reading is unavailable here'
                  : 'Checking'}
          </p>
        </div>

        <p className="mt-1.5 text-[0.75rem] leading-relaxed text-ink-muted">
          {offline === 'ready'
            ? 'Everything below works with the connection switched off. Turn it off and see.'
            : offline === 'caching'
              ? 'The app is still downloading itself onto this device. Leave this page open for a moment.'
              : offline === 'unsupported'
                ? 'This browser has no service worker — a private window, usually. Your library is still stored locally; the app itself needs the network to load.'
                : ''}
        </p>

        <ul className="mt-3.5 space-y-2">
          {OFFLINE.map((line) => (
            <li key={line} className="flex items-start gap-2.5 text-[0.8125rem] text-ink-secondary">
              <Check
                size={14}
                strokeWidth={2.2}
                className="mt-[3px] shrink-0 text-[var(--accent)]"
                aria-hidden
              />
              {line}
            </li>
          ))}
        </ul>

        <p className="mt-3.5 border-t border-[var(--rule)] pt-3 text-[0.75rem] leading-relaxed text-ink-faint">
          Only <span className="text-ink-secondary">Discover</span> needs a connection — it is
          searching other people's catalogues. It says so when there is none, and comes back on its
          own when there is.
        </p>
      </div>
    </div>
  )
}
