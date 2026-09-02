import { useState } from 'react'
import { Download, HardDrive, Lock, Monitor, Moon, Sun, Trash2 } from 'lucide-react'
import { AppShell } from '@/components/ui/AppShell'
import { BackupPanel } from '@/components/settings/BackupPanel'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { ReaderSettings } from '@/components/reader/ReaderSettings'
import { useSettings } from '@/hooks/useSettings'
import { useStorage } from '@/hooks/useStorage'
import { useInstallPrompt, isStandalone } from '@/lib/pwa/useInstallPrompt'
import { booksRepo, settingsRepo, db } from '@/lib/db'
import { formatBytes, requestPersistentStorage } from '@/lib/storage/estimate'
import type { ThemeMode } from '@/types'
import { cn } from '@/lib/cn'

export function SettingsPage() {
  const settings = useSettings()
  const storage = useStorage()
  const { canInstall, install } = useInstallPrompt()
  const [clearing, setClearing] = useState(false)
  const [persistMsg, setPersistMsg] = useState('')

  /**
   * Exports metadata only — highlights, bookmarks, progress and titles — and
   * deliberately not the PDFs. A library of scans would be hundreds of
   * megabytes, and the files are already on this device; what is irreplaceable
   * is the reading you did on top of them.
   */
  async function exportLibrary() {
    const [books, highlights, bookmarks] = await Promise.all([
      db.books.toArray(),
      db.highlights.toArray(),
      db.bookmarks.toArray(),
    ])
    const payload = {
      app: 'Folio',
      version: 1,
      exportedAt: new Date().toISOString(),
      note: 'Metadata only. The PDF files themselves remain on your device.',
      books: books.map(({ fileBlob: _f, cover: _c, ...meta }) => meta),
      highlights,
      bookmarks,
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `folio-library-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const usedPct =
    storage?.usageBytes !== undefined && storage.quotaBytes
      ? Math.min(100, (storage.usageBytes / storage.quotaBytes) * 100)
      : null

  return (
    <AppShell>
      <div className="mx-auto max-w-[720px] px-6 pb-28 pt-6 md:px-10 md:pb-16 md:pt-14">
        <header className="mb-10">
          <h1 className="text-display leading-none">Settings</h1>
          <p className="mt-2 text-[0.875rem] text-ink-muted">How Folio looks, reads, and remembers.</p>
        </header>

        {/* ---- Appearance ---- */}
        <Panel title="Appearance">
          <div className="flex gap-1 rounded-lg bg-[var(--surface-sunken)] p-1">
            {(
              [
                { value: 'light', label: 'Light', icon: Sun },
                { value: 'dark', label: 'Dark', icon: Moon },
                { value: 'system', label: 'System', icon: Monitor },
              ] as Array<{ value: ThemeMode; label: string; icon: typeof Sun }>
            ).map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                onClick={() => void settingsRepo.update({ theme: value })}
                className={cn(
                  'flex flex-1 items-center justify-center gap-2 rounded-md py-2 text-[0.8125rem] transition-colors duration-150',
                  settings.theme === value
                    ? 'bg-[var(--surface-raised)] text-ink shadow-[var(--shadow-sm)]'
                    : 'text-ink-muted hover:text-ink-secondary',
                )}
              >
                <Icon size={14} strokeWidth={1.7} />
                {label}
              </button>
            ))}
          </div>
        </Panel>

        {/* ---- Reading ---- */}
        <Panel title="Reading" description="Defaults for every book you open.">
          <ReaderSettings settings={settings} canDouble />
        </Panel>

        {/* ---- Storage (spec §8) ---- */}
        <Panel
          title="Library storage"
          description="Everything Folio keeps lives in this browser, on this device."
        >
          <div className="mb-5 grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Stat label="Books stored" value={storage ? String(storage.bookCount) : '—'} />
            <Stat label="Your books" value={storage ? formatBytes(storage.libraryBytes) : '—'} />
            <Stat
              label="Space available"
              value={
                storage?.quotaBytes !== undefined && storage.usageBytes !== undefined
                  ? formatBytes(storage.quotaBytes - storage.usageBytes)
                  : 'Unknown'
              }
            />
          </div>

          {usedPct !== null && (
            <div className="mb-5">
              <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--surface-sunken)]">
                <div
                  className="h-full rounded-full transition-[width] duration-700 ease-[var(--ease-paper)]"
                  style={{
                    width: `${Math.max(1, usedPct)}%`,
                    background: storage?.nearLimit ? '#a13b3b' : 'var(--accent)',
                  }}
                />
              </div>
              <p className="mt-2 text-[0.6875rem] tabular-nums text-ink-faint">
                {formatBytes(storage!.usageBytes!)} of {formatBytes(storage!.quotaBytes!)} used by this site
              </p>
            </div>
          )}

          {storage?.nearLimit && (
            <p className="mb-5 rounded-lg border border-[#a13b3b]/30 bg-[#a13b3b]/[0.06] p-3 text-[0.75rem] leading-relaxed text-ink-secondary">
              You are close to this browser's storage limit. Remove a book you have finished before
              adding more, or the browser may start evicting data on its own.
            </p>
          )}

          {storage && !storage.persisted && (
            <div className="mb-5 flex items-start gap-3 rounded-lg bg-[var(--surface-sunken)] p-3">
              <HardDrive size={15} strokeWidth={1.6} className="mt-0.5 shrink-0 text-ink-muted" />
              <div className="flex-1">
                <p className="text-[0.75rem] leading-relaxed text-ink-secondary">
                  Your library is not marked as persistent, so the browser could clear it if the device
                  runs short of space.
                </p>
                <button
                  onClick={async () => {
                    const ok = await requestPersistentStorage()
                    setPersistMsg(
                      ok
                        ? 'Your library is now marked persistent.'
                        : 'The browser declined. It usually grants this after the app is installed or used a few times.',
                    )
                  }}
                  className="mt-1.5 text-[0.75rem] text-[var(--accent)] underline underline-offset-2"
                >
                  Ask the browser to keep it
                </button>
                {persistMsg && <p className="mt-1.5 text-[0.6875rem] text-ink-faint">{persistMsg}</p>}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => void exportLibrary()}>
              <Download size={14} strokeWidth={1.8} />
              Export library metadata
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setClearing(true)}
              disabled={!storage || storage.bookCount === 0}
              className="text-[#a13b3b] hover:bg-[#a13b3b]/10 hover:text-[#8f2f2f]"
            >
              <Trash2 size={14} strokeWidth={1.8} />
              Clear local library
            </Button>
          </div>
        </Panel>

        {/* ---- Install ---- */}
        {(canInstall || !isStandalone()) && (
          <Panel title="Install" description="Folio runs as its own app, with no connection required.">
            {canInstall ? (
              <Button variant="primary" onClick={() => void install()}>
                <Download size={15} strokeWidth={1.8} />
                Install Folio
              </Button>
            ) : (
              <p className="text-[0.8125rem] leading-relaxed text-ink-muted">
                {isStandalone()
                  ? 'Folio is installed and running as an app.'
                  : 'Your browser has not offered installation here. In Safari, use Share → Add to Home Screen; in Chrome, look for the install icon in the address bar.'}
              </p>
            )}
          </Panel>
        )}

        {/* ---- Privacy (spec §36) ---- */}
        <Panel title="Backup" description="The only copy that survives a cleared browser.">
          <BackupPanel />
        </Panel>

        <Panel title="Privacy">
          <div className="flex items-start gap-3">
            <Lock size={16} strokeWidth={1.6} className="mt-0.5 shrink-0 text-ink-muted" />
            <div className="space-y-2.5 text-[0.8125rem] leading-relaxed text-ink-secondary">
              <p>
                <span className="text-ink">Your books never leave this device.</span> PDFs you add are
                written straight into this browser's IndexedDB. Folio has no account system, no server,
                and no analytics — there is nowhere for a book to be sent.
              </p>
              <p>
                Your highlights, notes, bookmarks and reading positions are stored the same way, and are
                removed with the book they belong to.
              </p>
              <p>
                The one exception is <span className="text-ink">Discover</span>, which queries Open
                Library over the network. Those requests carry only your search terms — never anything
                from your library.
              </p>
              <p className="text-ink-faint">
                Because everything is local, clearing this browser's site data removes your library.
                Export your metadata first if you want a record of it.
              </p>
            </div>
          </div>
        </Panel>
      </div>

      <ConfirmDialog
        open={clearing}
        title="Clear your whole library?"
        body={
          <>
            All {storage?.bookCount ?? 0} books, along with every highlight, note and bookmark, will be
            removed from this device. This cannot be undone.
          </>
        }
        confirmLabel="Clear everything"
        destructive
        onCancel={() => setClearing(false)}
        onConfirm={() => {
          void booksRepo.clearAll()
          setClearing(false)
        }}
      />
    </AppShell>
  )
}

function Panel({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: React.ReactNode
}) {
  return (
    <section className="mb-8 border-t border-[var(--rule)] pt-7">
      <h2 className="font-ui text-[0.6875rem] font-medium uppercase tracking-[0.13em] text-ink-muted">
        {title}
      </h2>
      {description && <p className="mb-4 mt-1.5 text-[0.8125rem] text-ink-faint">{description}</p>}
      <div className={description ? '' : 'mt-4'}>{children}</div>
    </section>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[0.625rem] uppercase tracking-[0.1em] text-ink-faint">{label}</p>
      <p className="mt-1 font-display text-[1.5rem] leading-none text-ink">{value}</p>
    </div>
  )
}
