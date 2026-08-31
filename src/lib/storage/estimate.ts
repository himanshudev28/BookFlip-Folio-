import { db } from '@/lib/db'

export interface StorageReport {
  bookCount: number
  /** Bytes actually occupied by PDF payloads + covers, summed from our own rows. */
  libraryBytes: number
  /** Browser's view of the whole origin. Undefined where unsupported. */
  usageBytes?: number
  quotaBytes?: number
  /** True once we are within 15% of the quota (spec §8). */
  nearLimit: boolean
  persisted: boolean
}

const NEAR_LIMIT_RATIO = 0.85

export async function getStorageReport(): Promise<StorageReport> {
  const books = await db.books.toArray()
  const libraryBytes = books.reduce((total, b) => total + b.fileSize + (b.cover?.size ?? 0), 0)

  let usageBytes: number | undefined
  let quotaBytes: number | undefined
  if (navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate()
      usageBytes = est.usage
      quotaBytes = est.quota
    } catch {
      /* Safari private mode throws; the library figure below still stands. */
    }
  }

  let persisted = false
  if (navigator.storage?.persisted) {
    try {
      persisted = await navigator.storage.persisted()
    } catch {
      /* ignore */
    }
  }

  const nearLimit = usageBytes !== undefined && quotaBytes !== undefined && quotaBytes > 0
    ? usageBytes / quotaBytes > NEAR_LIMIT_RATIO
    : false

  return { bookCount: books.length, libraryBytes, usageBytes, quotaBytes, nearLimit, persisted }
}

/**
 * Asks the browser to exempt Folio from storage eviction. Best-effort: Chrome
 * grants it on engagement, Firefox prompts, Safari ignores it. A refusal is
 * not an error — the library still works, it is just evictable under pressure.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) return false
  try {
    return await navigator.storage.persist()
  } catch {
    return false
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`
}
