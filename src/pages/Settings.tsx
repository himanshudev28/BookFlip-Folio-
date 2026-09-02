import { useState } from 'react'
import { Download, Lock, Monitor, Moon, Sun } from 'lucide-react'
import { AppShell } from '@/components/ui/AppShell'
import { AdvancedMotionToggle } from '@/components/settings/AdvancedMotionToggle'
import { BackupPanel } from '@/components/settings/BackupPanel'
import { ReadingRoomPanel } from '@/components/settings/ReadingRoomPanel'
import { StoragePanel } from '@/components/settings/StoragePanel'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { ReaderSettings } from '@/components/reader/ReaderSettings'
import { useSettings } from '@/hooks/useSettings'
import { useAmbience } from '@/hooks/useAmbience'
import { useStorage } from '@/hooks/useStorage'
import { booksRepo, settingsRepo, db } from '@/lib/db'
import type { ThemeMode } from '@/types'
import { cn } from '@/lib/cn'

export function SettingsPage() {
  const settings = useSettings()
  const storage = useStorage()
  const [clearing, setClearing] = useState(false)
  // So the ambience tiles below can be heard as they are chosen. Bound to this
  // screen, so walking away from Settings ends the audition.
  useAmbience(settings.ambience, settings.ambienceVolume, true)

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

        {/* ---- Motion (spec §38) ----
             Above Reading, because it is about the app rather than about a
             book, and because the Motion control inside Reading is the one it
             most needs to be told apart from. */}
        <Panel title="Motion">
          <AdvancedMotionToggle settings={settings} />
        </Panel>

        {/* ---- Reading ---- */}
        <Panel title="Reading" description="Defaults for every book you open.">
          <ReaderSettings settings={settings} canDouble />
        </Panel>

        {/* ---- Reading room: install, and what survives losing the network ---- */}
        <Panel
          title="Reading room"
          description="Folio runs as its own app, and keeps working when the connection does not."
        >
          <ReadingRoomPanel />
        </Panel>

        {/* ---- Storage (spec §8, §20) ---- */}
        <Panel
          title="Library storage"
          description="Everything Folio keeps lives in this browser, on this device."
        >
          <StoragePanel onClear={() => setClearing(true)} />
        </Panel>

        {/* ---- Privacy (spec §36) ---- */}
        <Panel title="Backup" description="The only copy that survives a cleared browser.">
          <BackupPanel />
          <div className="mt-5 border-t border-[var(--rule)] pt-4">
            <p className="mb-3 text-[0.75rem] leading-relaxed text-ink-faint">
              Or take just the reading — titles, progress, highlights and bookmarks as JSON, without
              the PDFs, which are large and already on this device.
            </p>
            <Button variant="secondary" size="sm" onClick={() => void exportLibrary()}>
              <Download size={14} strokeWidth={1.8} />
              Export library metadata
            </Button>
          </div>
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
