import { useCallback, useRef, useState } from 'react'
import { booksRepo, findDuplicate, type DuplicateMatch } from '@/lib/db'
import { ingestPdf } from '@/lib/pdf/ingest'
import { fingerprint } from '@/lib/pdf/fingerprint'
import { requestPersistentStorage } from '@/lib/storage/estimate'

export interface ImportJob {
  id: string
  fileName: string
  status: 'reading' | 'done' | 'error'
  error?: string
}

/**
 * What the reader chose to do about a book that is already on the shelf.
 *
 * Only two outcomes concern the import queue: keep going with this file, or
 * drop it. "Open the one I have" is `skip` plus a navigation, and the
 * navigation belongs to the page — a hook that imports books has no business
 * deciding where the router goes.
 */
export type DuplicateDecision = 'add' | 'skip'

export interface DuplicatePrompt {
  fileName: string
  match: DuplicateMatch
  decide: (decision: DuplicateDecision) => void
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
  const [duplicate, setDuplicate] = useState<DuplicatePrompt | null>(null)

  /**
   * Blocks this one import until the reader answers.
   *
   * The queue is sequential already, so awaiting a person here does not stall
   * anything that could otherwise be progressing — and asking about four
   * duplicates at once, out of order, would be worse than asking about each in
   * the order they were dropped.
   */
  const askAboutDuplicate = useCallback(
    (fileName: string, match: DuplicateMatch) =>
      new Promise<DuplicateDecision>((resolve) => {
        setDuplicate({
          fileName,
          match,
          decide: (decision) => {
            setDuplicate(null)
            resolve(decision)
          },
        })
      }),
    [],
  )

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
          // Fingerprint before parsing. Asking "you already have this" is worth
          // far more before a 300-page book has been rasterised than after.
          const hash = await fingerprint(file)
          const match = await findDuplicate(file, hash)

          if (match) {
            const decision = await askAboutDuplicate(file.name, match)
            if (decision === 'skip') {
              // Removed outright rather than marked failed: declining to add a
              // book you already own is not an error to be reported back.
              setJobs((prev) => prev.filter((j) => j.id !== job.id))
              continue
            }
          }

          const result = await ingestPdf(file)
          const id = await booksRepo.add({ ...result, contentHash: hash })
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
    [onImported, askAboutDuplicate],
  )

  const dismiss = useCallback((id: string) => {
    setJobs((prev) => prev.filter((j) => j.id !== id))
  }, [])

  return { jobs, importFiles, dismiss, duplicate, busy: jobs.some((j) => j.status === 'reading') }
}
