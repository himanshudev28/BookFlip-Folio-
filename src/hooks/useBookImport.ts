import { useCallback, useRef, useState } from 'react'
import { booksRepo } from '@/lib/db'
import { ingestPdf } from '@/lib/pdf/ingest'
import { requestPersistentStorage } from '@/lib/storage/estimate'

export interface ImportJob {
  id: string
  fileName: string
  status: 'reading' | 'done' | 'error'
  error?: string
}

/**
 * Drives PDF import (spec §6).
 *
 * Files are processed one at a time rather than in parallel: pdf.js
 * rasterisation is main-thread work, and three 200MB books racing each other
 * will jank the shelf animation that is showing their own progress.
 */
export function useBookImport(onImported?: (bookId: string) => void) {
  const [jobs, setJobs] = useState<ImportJob[]>([])
  const askedForPersistence = useRef(false)

  const importFiles = useCallback(
    async (files: File[]) => {
      const pdfs = files.filter((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name))
      const rejected = files.length - pdfs.length

      const queued: ImportJob[] = pdfs.map((f) => ({
        id: `${f.name}-${f.size}-${Math.random().toString(36).slice(2, 7)}`,
        fileName: f.name,
        status: 'reading',
      }))

      if (rejected > 0) {
        queued.push({
          id: `rejected-${Date.now()}`,
          fileName: rejected === 1 ? 'Skipped 1 file' : `Skipped ${rejected} files`,
          status: 'error',
          error: 'Only PDFs can be added',
        })
      }

      if (queued.length === 0) return
      setJobs((prev) => [...prev, ...queued])

      // First real import is the moment to ask the browser not to evict us.
      if (!askedForPersistence.current && pdfs.length > 0) {
        askedForPersistence.current = true
        void requestPersistentStorage()
      }

      for (let i = 0; i < pdfs.length; i++) {
        const file = pdfs[i]
        const job = queued[i]
        try {
          const result = await ingestPdf(file)
          const id = await booksRepo.add(result)
          setJobs((prev) => prev.map((j) => (j.id === job.id ? { ...j, status: 'done' } : j)))
          onImported?.(id)
        } catch (err) {
          setJobs((prev) =>
            prev.map((j) =>
              j.id === job.id
                ? { ...j, status: 'error', error: err instanceof Error ? err.message : 'Could not read this PDF' }
                : j,
            ),
          )
        }
      }

      // Successful jobs retire themselves; failures stay until dismissed so the
      // user actually finds out a book did not make it in.
      setTimeout(() => {
        setJobs((prev) => prev.filter((j) => j.status === 'error'))
      }, 2200)
    },
    [onImported],
  )

  const dismiss = useCallback((id: string) => {
    setJobs((prev) => prev.filter((j) => j.id !== id))
  }, [])

  return { jobs, importFiles, dismiss, busy: jobs.some((j) => j.status === 'reading') }
}
