import { useLiveQuery } from 'dexie-react-hooks'
import { collectionsRepo } from '@/lib/db'
import type { Collection } from '@/types'

/**
 * The reader's shelves, in their order.
 *
 * Defaulted to an empty array rather than `undefined`: unlike the library
 * itself there is no skeleton for a rail of collections, and a first paint with
 * no rows is exactly right for the very common case of having none.
 */
export function useCollections(): Collection[] {
  return useLiveQuery(() => collectionsRepo.list(), [], [])
}
