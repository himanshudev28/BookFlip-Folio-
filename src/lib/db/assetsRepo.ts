import { db } from './schema'
import type { StoredAsset } from '@/types'

/**
 * Binaries the reader supplied that are not books.
 *
 * Only one so far — the backdrop they chose for the reader — and it is stored
 * under a fixed key, so setting a new one replaces the old rather than
 * accumulating a gallery of images nobody can see or delete.
 */
export const assetsRepo = {
  async get(id: StoredAsset['id']): Promise<StoredAsset | undefined> {
    return db.assets.get(id)
  },

  async put(id: StoredAsset['id'], blob: Blob): Promise<void> {
    await db.assets.put({ id, blob, createdAt: Date.now() })
  },

  async remove(id: StoredAsset['id']): Promise<void> {
    await db.assets.delete(id)
  },
}
