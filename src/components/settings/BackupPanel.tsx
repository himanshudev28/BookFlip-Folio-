import { useRef, useState } from 'react'
import { Download, Loader2, Upload } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { NotAnArchiveError } from '@/lib/backup/archive'
import {
  archiveFileName,
  exportLibrary,
  importLibrary,
  type ExportProgress,
  type ImportSummary,
} from '@/lib/backup/library'

/**
 * Backup and restore.
 *
 * The single most important control in a local-first reading app, and the one
 * nobody thinks about until it is too late. Everything Folio holds lives in one
 * browser's storage, which the browser will evict without asking — clearing
 * site data does it, and so does storage pressure on a phone. An export is the
 * only thing standing between the reader and losing a library they have spent
 * years annotating.
 *
 * So the copy here says what it protects against rather than describing the
 * mechanism. "Export library" is a feature; "your browser can delete all of
 * this without warning" is a reason.
 */
export function BackupPanel() {
  const fileInput = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState<'export' | 'import' | null>(null)
  const [progress, setProgress] = useState<ExportProgress | null>(null)
  const [result, setResult] = useState<ImportSummary | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function onExport() {
    setBusy('export')
    setError(null)
    setResult(null)
    try {
      const archive = await exportLibrary(setProgress)
      const url = URL.createObjectURL(archive)
      const link = document.createElement('a')
      link.href = url
      link.download = archiveFileName()
      link.click()
      // Released on a delay, not immediately: revoking the URL before the
      // browser has started reading from it cancels the download, and on a
      // multi-gigabyte library that read does not begin on this tick.
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The backup could not be created.')
    } finally {
      setBusy(null)
      setProgress(null)
    }
  }

  async function onImport(file: File | undefined) {
    if (!file) return
    setBusy('import')
    setError(null)
    setResult(null)
    try {
      setResult(await importLibrary(file, setProgress))
    } catch (err) {
      setError(
        err instanceof NotAnArchiveError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'That backup could not be restored.',
      )
    } finally {
      setBusy(null)
      setProgress(null)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  return (
    <div>
      <p className="mb-4 text-[0.8125rem] leading-relaxed text-ink-secondary">
        Your books, notes and reading history live in this browser and nowhere else. Browsers clear
        site data without asking — a backup is the only copy that survives that.
      </p>

      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => void onExport()} disabled={busy !== null}>
          {busy === 'export' ? (
            <Loader2 size={15} className="animate-spin" strokeWidth={1.8} />
          ) : (
            <Download size={15} strokeWidth={1.8} />
          )}
          Export library
        </Button>

        <Button variant="secondary" onClick={() => fileInput.current?.click()} disabled={busy !== null}>
          {busy === 'import' ? (
            <Loader2 size={15} className="animate-spin" strokeWidth={1.8} />
          ) : (
            <Upload size={15} strokeWidth={1.8} />
          )}
          Restore a backup
        </Button>
      </div>

      <input
        ref={fileInput}
        type="file"
        accept=".folio"
        className="hidden"
        onChange={(e) => void onImport(e.target.files?.[0])}
      />

      {progress && (
        <p className="mt-3 text-[0.6875rem] tabular-nums text-ink-faint">
          {busy === 'export' ? 'Packing' : 'Restoring'} {progress.table}
          {progress.total > 0 ? ` — ${progress.done} of ${progress.total}` : ''}
        </p>
      )}

      {result && (
        <p className="mt-3 text-[0.75rem] text-ink-secondary">
          Restored {result.booksAdded} {result.booksAdded === 1 ? 'book' : 'books'}
          {result.booksSkipped > 0 && `, skipped ${result.booksSkipped} already here`}
          {result.recordsRestored > 0 && `, with ${result.recordsRestored} notes and marks`}.
          {result.settingsRestored && ' Your settings came back too.'}
        </p>
      )}

      {error && <p className="mt-3 text-[0.75rem] text-[#a13b3b]">{error}</p>}

      <p className="mt-4 text-[0.6875rem] leading-relaxed text-ink-faint">
        Restoring merges into what is already here: books you already have are left alone, so the
        same backup can be restored twice without making duplicates.
      </p>
    </div>
  )
}
