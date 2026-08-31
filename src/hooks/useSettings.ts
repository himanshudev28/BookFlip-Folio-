import { useLiveQuery } from 'dexie-react-hooks'
import { DEFAULT_SETTINGS, settingsRepo } from '@/lib/db'
import type { Settings } from '@/types'

/**
 * Never returns undefined — settings must be readable on first paint, before
 * IndexedDB has answered, or every consumer would need a loading branch.
 */
export function useSettings(): Settings {
  return useLiveQuery(() => settingsRepo.get(), [], DEFAULT_SETTINGS)
}
